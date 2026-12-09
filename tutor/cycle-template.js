// Plantilla Genérica Basada en Datos para el Ciclo Pedagógico de 5 Fases
// Fases: Jugar → Predecir → Nombrar → (#intro papel y lápiz) → Operar → Automatizar
// Reglas universales:
// - Jugar, Predecir y Nombrar llevan affectsMastery: false (nunca mueven dominio ni cuentan como fallo).
// - Saltar Jugar o Predecir se registra en phaseLog como salto, nunca como fallo.
// - Operar y Automatizar mueven dominio (affectsMastery: true); 2 fallos en Operar ofrecen alternativa visual/prerrequisito.
// - En la primera ronda de Automatizar de una habilidad (!phaseDone.challenge), la velocidad no pesa en dominio ni Leitner.
// - Las tarjetas de Automatizar se ordenan de más fácil a más difícil sin llevada/préstamo doble al inicio.

import { getSkillById, SKILL_MAP, BRANCH_MAP } from './skills.js';
import { engine } from './engine.js';
import { createFusionEngine } from './engines/fusion-engine.js';
import { phaseLog } from './phase-log.js';
import { pickPhrase } from './phrases.js';
import {
  COL_FULL,
  createVerticalWorkpad,
  diagnoseVerticalMistake,
  bindVerticalWorkpadEvents,
  renderVisualBoard,
} from './cycle.js';
import {
  renderTutorAvatar,
  speakText,
  stopSpeech,
  sfxSuccess,
  sfxStep,
  sfxNeutral,
  sfxLevelUp,
  spawnParticles,
} from './feedback.js';

export const FIVE_PHASE_ORDER = Object.freeze(['play', 'predict', 'name', 'operate', 'automate']);
export const NON_MASTERY_PHASES = new Set(['play', 'predict', 'name']);

let paperIntroShownInSession = false;

export function shouldShowPaperIntro() {
  return !paperIntroShownInSession;
}

export function markPaperIntroSeen() {
  paperIntroShownInSession = true;
}

export function resetPaperIntroForTest() {
  paperIntroShownInSession = false;
}

export function parseBinaryArithmeticCard(q) {
  const m = String(q || '').match(/(\d+)\s*([+\-−])\s*(\d+)/);
  if (!m) return null;
  const a = parseInt(m[1], 10);
  const op = m[2] === '+' ? '+' : '−';
  const b = parseInt(m[3], 10);
  return { a, op, b };
}

export function countCarriesOrBorrows(a, b, op = '+') {
  let x = Math.abs(Math.floor(a));
  let y = Math.abs(Math.floor(b));
  let count = 0;
  let carry = 0;
  while (x > 0 || y > 0) {
    const dx = x % 10;
    const dy = y % 10;
    if (op === '+') {
      const sum = dx + dy + carry;
      if (sum >= 10) {
        count += 1;
        carry = 1;
      } else {
        carry = 0;
      }
    } else {
      const eff = dx - carry;
      if (eff < dy) {
        count += 1;
        carry = 1;
      } else {
        carry = 0;
      }
    }
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
  }
  return count;
}

// Ordena tarjetas de Automatizar de más fácil a más difícil:
// 1) Sin llevada/préstamo doble al inicio (+1000 por cada reagrupamiento extra si hay >= 2)
// 2) Primero 2 cifras ± 1 cifra, luego 2 cifras ± 2 cifras (+200 si b >= 10)
// 3) Desempate ascendente por magnitud de los operandos
export function scoreAutomateCardDifficulty(card) {
  const parsed = parseBinaryArithmeticCard(card?.q);
  if (!parsed) return Number(card?.a || 0);
  const { a, b, op } = parsed;
  const regroupCount = countCarriesOrBorrows(a, b, op);
  const multiRegroupPenalty = regroupCount >= 2 ? 1000 * regroupCount : 0;
  const twoDigitSecondPenalty = b >= 10 ? 200 : 0;
  const magnitude = a + b;
  return multiRegroupPenalty + twoDigitSecondPenalty + magnitude;
}

// Regla pura para decidir la alternativa tras 2 fallos en Operar (testeable en Node)
export function evaluateOperateFailure({
  consecutiveFails = 0,
  engineResult = null,
  skillId = 'add_carry_1',
  fallbackPrereq = null,
  offerMessage = null,
} = {}) {
  const showAlternative = consecutiveFails >= 2 || engineResult?.action === 'step_back';
  const def = SKILL_MAP[skillId];
  const defaultPrereq = fallbackPrereq || (def?.prereqs?.[0] ?? null);
  const prereqId = engineResult?.recommendation && engineResult.recommendation !== skillId
    ? engineResult.recommendation
    : defaultPrereq;

  if (!showAlternative) {
    return {
      showAlternative: false,
      prereqId,
      options: [],
    };
  }

  const options = [
    { id: 'blocks', label: '🧲 Ver con bloques (Nombrar)' },
  ];
  if (prereqId) {
    const pre = getSkillById(prereqId);
    options.push({ id: 'prereq', skillId: prereqId, label: `🧩 Practicar: ${pre.title}` });
  }
  options.push({ id: 'hint_retry', label: '👀 Ver pista completa y reintentar' });

  return {
    showAlternative: true,
    prereqId,
    message: offerMessage || 'Dos tropiezos seguidos son una señal para mirarlo con calma. Puedes ver los bloques otra vez, practicar el paso anterior o intentar con pista aquí.',
    options,
  };
}

// Regla pura para registrar resultados de fase garantizando affectsMastery: false en fases iniciales
// y garantizando que saltar Jugar/Predecir NUNCA cuente como fallo ni mueva dominio.
export function recordPhaseOutcome({
  engineInstance = engine,
  logger = phaseLog,
  skillId = 'add_carry_1',
  phase = 'play',
  ok = true,
  ms = 4000,
  hints = 0,
  skipped = false,
} = {}) {
  if (skipped) {
    const entry = logger ? logger.markSkipped() : null;
    return { affectsMastery: false, skipped: true, logEntry: entry, engineResult: null };
  }

  const isNonMastery = NON_MASTERY_PHASES.has(phase);
  if (isNonMastery) {
    const engineResult = engineInstance.recordAttempt(skillId, {
      ok: Boolean(ok),
      ms,
      hints,
      mode: phase,
      affectsMastery: false,
    });
    return { affectsMastery: false, skipped: false, logEntry: null, engineResult };
  }

  if (!ok && logger) {
    logger.recordFail(1);
  }
  const engineResult = engineInstance.recordAttempt(skillId, {
    ok: Boolean(ok),
    ms,
    hints,
    mode: phase === 'automate' ? 'flashcard' : 'solo',
    affectsMastery: true,
  });
  return { affectsMastery: true, skipped: false, logEntry: null, engineResult };
}

export function buildAutomateDeck(
  engineInstance = engine,
  skillId = 'add_carry_1',
  count = 5,
  now = Date.now(),
  seedCards = []
) {
  if (!Array.isArray(engineInstance.state.leitner)) {
    engineInstance.state.leitner = [];
  }
  const existing = engineInstance.state.leitner.filter(c => c.skillId === skillId);
  if (existing.length === 0 && Array.isArray(seedCards) && seedCards.length > 0) {
    for (const seed of seedCards) {
      if (!engineInstance.state.leitner.some(c => c.id === seed.id)) {
        engineInstance.state.leitner.push({
          id: seed.id,
          skillId,
          q: seed.q,
          a: seed.a,
          box: 1,
          nextDue: 0,
          seen: 0,
          ok: 0,
        });
      }
    }
    engineInstance.save();
  }

  // 1) Primero toma tarjetas Leitner pendientes de repaso o nunca vistas
  const dueOrUnseen = engineInstance.state.leitner
    .filter(c => c.skillId === skillId && ((c.seen || 0) === 0 || (c.nextDue || 0) <= now))
    .slice()
    .sort((a, b) => (a.box || 1) - (b.box || 1) || (a.nextDue || 0) - (b.nextDue || 0));

  const deck = [];
  const seenPrompts = new Set();
  for (const card of dueOrUnseen) {
    if (deck.length >= count) break;
    if (seenPrompts.has(card.q)) continue;
    seenPrompts.add(card.q);
    deck.push({ ...card, ephemeral: false });
  }

  // 2) Completa los huecos restantes con tarjetas efímeras de makeProblem deduplicadas en la ronda
  // Evita llevadas/préstamos dobles en los primeros intentos para mantener una curva amable
  const def = SKILL_MAP[skillId];
  const tier = engineInstance.getSkillState(skillId)?.endlessTier || 0;
  let guard = 0;
  while (deck.length < count && def && typeof def.makeProblem === 'function' && guard < 60) {
    guard += 1;
    const p = def.makeProblem(tier);
    if (!p || typeof p.answer !== 'number' || !p.text || seenPrompts.has(p.text)) continue;
    const parsed = parseBinaryArithmeticCard(p.text);
    const regroupCount = parsed ? countCarriesOrBorrows(parsed.a, parsed.b, parsed.op) : 0;
    if (regroupCount >= 2 && guard < 45) continue;
    seenPrompts.add(p.text);
    deck.push({
      id: `eph_${skillId}_${now}_${deck.length}_${guard}`,
      skillId,
      q: p.text,
      a: p.answer,
      box: 1,
      ephemeral: true,
    });
  }

  // 3) Ordena toda la ronda de más fácil a más difícil (sin llevada/préstamo doble al inicio)
  deck.sort((a, b) => scoreAutomateCardDifficulty(a) - scoreAutomateCardDifficulty(b));

  return deck;
}

// Regla pura para registrar una tarjeta de Automatizar:
// - Leitner real: usa reviewFlashcard(..., { affectsMastery: true, ignoreSpeed }).
// - Efímera acertada: llama a recordAttempt sin tocar engine.state.leitner.
// - Efímera fallada: llama a recordAttempt y la siembra en Caja 1 para repaso espaciado.
// En la PRIMERA ronda de Automatizar de la habilidad (!phaseDone.challenge), la velocidad (ms)
// no pesa para dominio ni cajas Leitner: solo cuenta la precisión.
export function recordAutomateCardResult({ engineInstance = engine, card, ok, ms = 3000, isFirstRound = null } = {}) {
  if (!card) return null;
  const firstRound = isFirstRound !== null
    ? Boolean(isFirstRound)
    : !Boolean(engineInstance.getSkillState(card.skillId)?.phaseDone?.challenge);
  const ignoreSpeed = firstRound;

  if (!card.ephemeral) {
    const rev = engineInstance.reviewFlashcard(card.id, Boolean(ok), ms, { affectsMastery: true, ignoreSpeed });
    return {
      ephemeral: false,
      seededToBox1: false,
      ignoreSpeed,
      newBox: rev?.newBox || (ok ? Math.min(5, (card.box || 1) + 1) : 1),
      review: rev,
    };
  }

  const engineResult = engineInstance.recordAttempt(card.skillId, {
    ok: Boolean(ok),
    ms,
    hints: 0,
    mode: 'flashcard',
    affectsMastery: true,
    skipLeitnerExpand: true,
    ignoreSpeed,
  });

  let seededToBox1 = false;
  if (!ok) {
    if (!Array.isArray(engineInstance.state.leitner)) engineInstance.state.leitner = [];
    const alreadyExists = engineInstance.state.leitner.some(c => c.skillId === card.skillId && c.q === card.q);
    if (!alreadyExists) {
      engineInstance.state.leitner.push({
        id: `miss_${card.skillId}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        skillId: card.skillId,
        q: card.q,
        a: card.a,
        box: 1,
        nextDue: 0,
        seen: 1,
        ok: 0,
      });
      engineInstance.save();
      seededToBox1 = true;
    }
  }

  return {
    ephemeral: true,
    seededToBox1,
    ignoreSpeed,
    newBox: ok ? null : 1,
    engineResult,
  };
}

// Construye la locución automática respetando engine.state.readChoices
export function formatSpokenWithChoices(prompt, options = [], readChoices = false) {
  if (!readChoices || !Array.isArray(options) || options.length === 0) return prompt;
  const labels = options.map((opt, idx) => {
    const text = typeof opt === 'string' ? opt : opt?.label;
    return `Opción ${idx + 1}: ${text}`;
  });
  return `${prompt} ${labels.join('. ')}.`;
}

// ============================================================
// MONTADOR GENÉRICO DEL CICLO DE 5 FASES BASADO EN CONFIGURACIÓN
// ============================================================
export function mountFivePhaseCycle(container, config, callbacks = {}) {
  const { onSelectSkill, onSessionTick, onBack, onRoundComplete } = callbacks;
  const skillId = config.skillId;
  const skill = getSkillById(skillId);
  const branch = BRANCH_MAP[skill.branch];
  const phrases = config.phrases;
  const triggerAction = config.triggerAction || 'fuse'; // 'fuse' | 'explode'

  let phase = 'play';
  let showingPaperIntro = false;
  let completedPhases = { play: false, predict: false, name: false, operate: false, automate: false };

  let mood = 'explica';
  let tutorMsg = '';
  let activeEngine = null;
  let pendingTimer = null;

  // Estado fase Jugar
  let playActions = 0;

  // Estado fase Predecir
  const predictRounds = config.predict.rounds || [];
  let predictRound = 0;
  let predictPicked = null;
  let predictActed = false;

  // Estado fase Nombrar
  let nameActed = false;
  let nameStep = 0; // 0: acción manipulativa, 1: pregunta 1, 2: pregunta 2, 3: listo
  const nameProb = config.name.demoProb;

  // Estado fase Operar
  const OPERATE_TARGET = config.operate?.targetCount || 3;
  let prob = null;
  let workpad = null;
  let operateSolved = 0;
  let operateConsecutiveFails = 0;
  let hintLevel = 0;
  let probStartTime = performance.now();
  let operateBanner = null;

  // Estado fase Automatizar
  const AUTOMATE_COUNT = config.automate?.count || 5;
  let autoDeck = [];
  let autoIdx = 0;
  let autoInput = '';
  let autoStartTime = performance.now();
  let autoDone = false;
  let autoCorrectCount = 0;
  let autoLastBox = null;
  let autoIsFirstRound = true;

  function clearTimer() {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function destroyInteractiveEngine() {
    if (activeEngine) {
      activeEngine.destroy();
      activeEngine = null;
    }
  }

  function say(text, shouldSpeak = true) {
    tutorMsg = text;
    if (shouldSpeak) {
      speakText(text, engine.state.voiceEnabled);
    }
  }

  function startOperateProblem() {
    prob = typeof config.operate?.generateProblem === 'function'
      ? config.operate.generateProblem(engine)
      : engine.generateProblem(skill.id);
    workpad = createVerticalWorkpad(prob);
    hintLevel = 0;
    probStartTime = performance.now();
    operateBanner = null;
  }

  function enterPhase(nextPhase, { fromSkip = false, fromComplete = false } = {}) {
    clearTimer();
    destroyInteractiveEngine();
    stopSpeech();

    if (phaseLog.getActive()) {
      if (fromSkip) {
        phaseLog.markSkipped();
      } else if (fromComplete) {
        phaseLog.markCompleted();
      } else {
        phaseLog.markAbandoned();
      }
    }

    phase = nextPhase;
    showingPaperIntro = false;
    operateBanner = null;

    if (phase === 'play') {
      playActions = 0;
      mood = 'explica';
      phaseLog.startPhase(skill.id, 'play');
      say(phrases.play.intro);
      render();
      mountPlayEngine();
      return;
    }

    if (phase === 'predict') {
      predictRound = 0;
      predictPicked = null;
      predictActed = false;
      mood = 'pensando';
      phaseLog.startPhase(skill.id, 'predict');
      const r0 = predictRounds[0];
      const r1Spoken = formatSpokenWithChoices(r0.prompt, r0.options, engine.state.readChoices);
      say(r0.prompt, false);
      speakText(r1Spoken, engine.state.voiceEnabled);
      render();
      mountPredictEngine();
      return;
    }

    if (phase === 'name') {
      nameActed = false;
      nameStep = 0;
      mood = 'explica';
      phaseLog.startPhase(skill.id, 'name');
      say(phrases.name.intro);
      render();
      mountNameEngine();
      return;
    }

    if (phase === 'operate') {
      if (shouldShowPaperIntro()) {
        showingPaperIntro = true;
        mood = 'explica';
        say(phrases.paperIntro.body);
        render();
        return;
      }
      beginOperatePhase();
      return;
    }

    if (phase === 'automate') {
      autoIsFirstRound = !Boolean(engine.getSkillState(skill.id)?.phaseDone?.challenge);
      autoDeck = buildAutomateDeck(engine, skill.id, AUTOMATE_COUNT, Date.now(), config.automate?.seedCards || []);
      autoIdx = 0;
      autoInput = '';
      autoDone = false;
      autoCorrectCount = 0;
      autoLastBox = null;
      autoStartTime = performance.now();
      mood = 'animado';
      phaseLog.startPhase(skill.id, 'automate');
      const firstQ = autoDeck[0]?.q || config.automate?.fallbackQuestion || '';
      say(`${phrases.automate.intro} ${phrases.automate.askCard(firstQ)}`);
      render();
    }
  }

  function beginOperatePhase() {
    showingPaperIntro = false;
    operateSolved = 0;
    operateConsecutiveFails = 0;
    mood = 'explica';
    phaseLog.startPhase(skill.id, 'operate');
    startOperateProblem();
    say(phrases.operate.start);
    render();
  }

  function mountPlayEngine() {
    destroyInteractiveEngine();
    const host = container.querySelector('#mtAcFusionStage');
    if (!host) return;
    const playCfg = config.play;
    const onPrimaryAction = ({ targetEl, particleColor }) => {
      playActions += 1;
      completedPhases.play = true;
      mood = 'celebrando';
      spawnParticles(targetEl, particleColor, 18);
      say(playActions === 1 ? phrases.play.firstAction : phrases.play.extraAction);
      recordPhaseOutcome({
        engineInstance: engine,
        logger: phaseLog,
        skillId: skill.id,
        phase: 'play',
        ok: true,
      });
      syncPlayFooter();
      syncTutorBubble();
    };
    const onSecondaryAction = () => {
      if (phrases.play.secondaryAction) {
        mood = 'animado';
        say(phrases.play.secondaryAction);
        syncTutorBubble();
      }
    };

    activeEngine = createFusionEngine(host, {
      mode: 'lesson',
      showHundreds: Boolean(playCfg.showHundreds),
      showSymbols: false,
      showPlusFive: playCfg.showPlusFive !== false,
      initialState: playCfg.initialState,
      onChange: (st) => {
        if (playActions === 0 && typeof playCfg.onChangeHint === 'function') {
          const hintKey = playCfg.onChangeHint(st);
          if (hintKey && phrases.play[hintKey]) {
            mood = hintKey === 'readyAction' ? 'animado' : 'explica';
            say(phrases.play[hintKey]);
            syncTutorBubble();
          }
        }
      },
      onFuse: triggerAction === 'fuse' ? onPrimaryAction : onSecondaryAction,
      onExplode: triggerAction === 'explode' ? onPrimaryAction : onSecondaryAction,
    });
  }

  function mountPredictEngine() {
    destroyInteractiveEngine();
    const host = container.querySelector('#mtAcFusionStage');
    if (!host) return;
    const roundCfg = predictRounds[predictRound] || predictRounds[0];
    const onPrimaryAction = ({ targetEl, particleColor }) => {
      predictActed = true;
      mood = 'celebrando';
      spawnParticles(targetEl, particleColor, 18);
      if (predictRound + 1 >= predictRounds.length) {
        completedPhases.predict = true;
      }
      say(roundCfg.afterAction);
      renderPredictControls();
      syncTutorBubble();
    };

    activeEngine = createFusionEngine(host, {
      mode: 'lesson',
      showHundreds: Boolean(roundCfg.showHundreds),
      showSymbols: false,
      showPlusFive: false,
      initialState: roundCfg.initialState,
      onFuse: triggerAction === 'fuse' ? onPrimaryAction : undefined,
      onExplode: triggerAction === 'explode' ? onPrimaryAction : undefined,
    });
  }

  function mountNameEngine() {
    destroyInteractiveEngine();
    const host = container.querySelector('#mtAcFusionStage');
    if (!host) return;
    const nameCfg = config.name;
    const onPrimaryAction = ({ targetEl, particleColor }) => {
      if (!nameActed) {
        nameActed = true;
        nameStep = 1;
        mood = 'celebrando';
        spawnParticles(targetEl, particleColor, 18);
        const base = `${phrases.name.afterAction} ${phrases.name.q1Prompt}`;
        const spoken = formatSpokenWithChoices(base, nameCfg.q1Options, engine.state.readChoices);
        say(base, false);
        speakText(spoken, engine.state.voiceEnabled);
        syncNameSideBoard();
        renderNameControls();
        syncTutorBubble();
      }
    };

    activeEngine = createFusionEngine(host, {
      mode: 'lesson',
      showHundreds: Boolean(nameCfg.showHundreds),
      showSymbols: true,
      showPlusFive: false,
      initialState: nameCfg.initialState,
      onFuse: triggerAction === 'fuse' ? onPrimaryAction : undefined,
      onExplode: triggerAction === 'explode' ? onPrimaryAction : undefined,
    });
  }

  function syncTutorBubble() {
    const bubble = container.querySelector('#mtAcTutorRow');
    if (!bubble) return;
    bubble.innerHTML = `
      ${renderTutorAvatar(mood, 60)}
      <div class="mt-speech">${tutorMsg}</div>
      <button type="button" class="mt-speak-btn" id="mtAcReplayVoice" title="Escuchar otra vez" aria-label="Escuchar explicación del Profesor">🔊</button>
    `;
    bubble.querySelector('#mtAcReplayVoice')?.addEventListener('click', () => {
      speakText(tutorMsg, true);
    });
  }

  function syncPlayFooter() {
    const deck = container.querySelector('#mtAcDeck');
    if (!deck || phase !== 'play') return;
    const playCfg = config.play;
    deck.innerHTML = `
      <div class="mt-ac-card">
        <h3>${playCfg.heading}</h3>
        <p class="mt-muted">${playCfg.description}</p>
        <div class="mt-ac-stat mt-tabular">${playCfg.statLabel}: <strong>${playActions}</strong></div>
        <div class="mt-action-row" style="margin-top:14px">
          ${playActions >= 1
            ? `<button type="button" class="mt-btn-pri" id="mtPlayNext">${playCfg.readyCta || '¡Listo! Ir a Predecir →'}</button>`
            : `<button type="button" class="mt-btn-sec" id="mtPlayAddHint">🔊 Repetir instrucción</button>`}
          <button type="button" class="mt-btn-ghost" id="mtSkipPhase">Saltar a Predecir →</button>
        </div>
      </div>
    `;
    deck.querySelector('#mtPlayNext')?.addEventListener('click', () => {
      sfxStep();
      enterPhase('predict', { fromComplete: true });
    });
    deck.querySelector('#mtPlayAddHint')?.addEventListener('click', () => {
      speakText(tutorMsg, true);
    });
    deck.querySelector('#mtSkipPhase')?.addEventListener('click', () => {
      sfxStep();
      enterPhase('predict', { fromSkip: true });
    });
  }

  function renderPredictControls() {
    const deck = container.querySelector('#mtAcDeck');
    if (!deck || phase !== 'predict') return;

    const roundCfg = predictRounds[predictRound] || predictRounds[0];
    const options = roundCfg.options || [];
    const isLastRound = predictRound + 1 >= predictRounds.length;
    const helperText = predictPicked === null
      ? config.predict.pickPrompt
      : (predictActed ? config.predict.verifiedPrompt : config.predict.verifyPrompt);

    deck.innerHTML = `
      <div class="mt-ac-card">
        <div class="mt-solo-meta">Predicción ${predictRound + 1} de ${predictRounds.length} · Sin puntaje ni errores</div>
        <p class="mt-muted">${helperText}</p>
        <div class="mt-ac-choices">
          ${options.map(opt => `
            <button type="button" class="mt-ac-choice ${predictPicked === opt.id ? 'picked' : ''}" data-pred="${opt.id}" ${predictActed ? 'disabled' : ''}>
              <span>${opt.label}</span>
            </button>
          `).join('')}
        </div>
        <div class="mt-action-row" style="margin-top:14px">
          <button type="button" class="mt-btn-sec" id="mtPredReadOpts">🔊 Leer opciones</button>
          ${predictActed && !isLastRound
            ? `<button type="button" class="mt-btn-pri" id="mtPredNextRound">Siguiente predicción →</button>`
            : predictActed && isLastRound
            ? `<button type="button" class="mt-btn-pri" id="mtPredDone">¡Ir a Nombrar! →</button>`
            : ''}
          <button type="button" class="mt-btn-ghost" id="mtSkipPhase">Saltar a Nombrar →</button>
        </div>
      </div>
    `;

    deck.querySelector('#mtPredReadOpts')?.addEventListener('click', () => {
      const readLine = `${tutorMsg} Las opciones son: ${options.map((o, i) => `Opción ${i + 1}: ${o.label}`).join('. ')}.`;
      speakText(readLine, true);
    });

    deck.querySelectorAll('[data-pred]').forEach(btn => {
      btn.addEventListener('click', () => {
        const chosen = options.find(o => o.id === btn.dataset.pred);
        if (!chosen) return;
        predictPicked = chosen.id;
        // Predecir NUNCA afecta el dominio ni cuenta como fallo
        recordPhaseOutcome({
          engineInstance: engine,
          logger: phaseLog,
          skillId: skill.id,
          phase: 'predict',
          ok: chosen.isMatch,
          skipped: false,
        });
        sfxStep();
        mood = chosen.isMatch ? 'feliz' : 'animado';
        say(chosen.isMatch ? roundCfg.afterPickMatch : roundCfg.afterPickCuriosity);
        renderPredictControls();
        syncTutorBubble();
      });
    });

    deck.querySelector('#mtPredNextRound')?.addEventListener('click', () => {
      sfxStep();
      predictRound += 1;
      predictPicked = null;
      predictActed = false;
      mood = 'pensando';
      const nextCfg = predictRounds[predictRound];
      const nextSpoken = formatSpokenWithChoices(
        nextCfg.prompt,
        nextCfg.options,
        engine.state.readChoices
      );
      say(nextCfg.prompt, false);
      speakText(nextSpoken, engine.state.voiceEnabled);
      renderPredictControls();
      syncTutorBubble();
      mountPredictEngine();
    });

    deck.querySelector('#mtPredDone')?.addEventListener('click', () => {
      sfxStep();
      enterPhase('name', { fromComplete: true });
    });

    deck.querySelector('#mtSkipPhase')?.addEventListener('click', () => {
      sfxStep();
      enterPhase('name', { fromSkip: true });
    });
  }

  function syncNameSideBoard() {
    const side = container.querySelector('#mtAcNameBoard');
    if (!side) return;
    const nameCfg = config.name;
    side.innerHTML = `
      <div class="mt-ac-side-title">Así se escribe: <strong>${nameProb.text}</strong></div>
      ${renderVisualBoard(nameProb, 0, {
        animateCarry: true,
        hideMarks: !nameActed,
        overrideRes: nameActed ? (nameCfg.overrideResAfterAction || []) : [],
      })}
    `;
  }

  function renderNameControls() {
    const deck = container.querySelector('#mtAcDeck');
    if (!deck || phase !== 'name') return;
    const nameCfg = config.name;

    if (nameStep === 0) {
      deck.innerHTML = `
        <div class="mt-ac-card">
          <h3>${nameCfg.preActionHeading}</h3>
          <p class="mt-muted">${nameCfg.preActionDesc}</p>
          <div class="mt-action-row" style="margin-top:12px">
            <button type="button" class="mt-btn-sec" id="mtNameSpeak">🔊 Escuchar explicación</button>
          </div>
        </div>
      `;
      deck.querySelector('#mtNameSpeak')?.addEventListener('click', () => speakText(tutorMsg, true));
      return;
    }

    if (nameStep === 1) {
      const q1Opts = nameCfg.q1Options;
      deck.innerHTML = `
        <div class="mt-ac-card">
          <div class="mt-solo-meta">Nombrar · Pregunta 1 de 2</div>
          <p><strong>${phrases.name.q1Prompt}</strong></p>
          <div class="mt-ac-choices">
            ${q1Opts.map(o => `<button type="button" class="mt-ac-choice" data-nq1="${o.id}">${o.label}</button>`).join('')}
          </div>
          <div class="mt-action-row" style="margin-top:10px">
            <button type="button" class="mt-btn-sec" id="mtNameReadOpts">🔊 Leer opciones</button>
          </div>
        </div>
      `;
      deck.querySelector('#mtNameReadOpts')?.addEventListener('click', () => {
        speakText(formatSpokenWithChoices(phrases.name.q1Prompt, q1Opts, true), true);
      });
      deck.querySelectorAll('[data-nq1]').forEach(btn => {
        btn.addEventListener('click', () => {
          const opt = q1Opts.find(o => o.id === btn.dataset.nq1);
          recordPhaseOutcome({ engineInstance: engine, logger: phaseLog, skillId: skill.id, phase: 'name', ok: Boolean(opt?.ok) });
          if (opt?.ok) {
            sfxSuccess();
            mood = 'feliz';
            nameStep = 2;
            const q2Base = `${phrases.name.q1Right} ${phrases.name.q2Prompt}`;
            const q2Spoken = formatSpokenWithChoices(q2Base, nameCfg.q2Options, engine.state.readChoices);
            say(q2Base, false);
            speakText(q2Spoken, engine.state.voiceEnabled);
            renderNameControls();
          } else {
            sfxNeutral();
            mood = 'explica';
            say(phrases.name.q1Wrong);
          }
          syncTutorBubble();
        });
      });
      return;
    }

    if (nameStep === 2) {
      const q2Opts = nameCfg.q2Options;
      deck.innerHTML = `
        <div class="mt-ac-card">
          <div class="mt-solo-meta">Nombrar · Pregunta 2 de 2</div>
          <p><strong>${phrases.name.q2Prompt}</strong></p>
          <div class="mt-ac-choices">
            ${q2Opts.map(o => `<button type="button" class="mt-ac-choice" data-nq2="${o.id}">${o.label}</button>`).join('')}
          </div>
          <div class="mt-action-row" style="margin-top:10px">
            <button type="button" class="mt-btn-sec" id="mtNameReadOpts">🔊 Leer opciones</button>
          </div>
        </div>
      `;
      deck.querySelector('#mtNameReadOpts')?.addEventListener('click', () => {
        speakText(formatSpokenWithChoices(phrases.name.q2Prompt, q2Opts, true), true);
      });
      deck.querySelectorAll('[data-nq2]').forEach(btn => {
        btn.addEventListener('click', () => {
          const opt = q2Opts.find(o => o.id === btn.dataset.nq2);
          recordPhaseOutcome({ engineInstance: engine, logger: phaseLog, skillId: skill.id, phase: 'name', ok: Boolean(opt?.ok) });
          if (opt?.ok) {
            sfxSuccess();
            mood = 'celebrando';
            nameStep = 3;
            completedPhases.name = true;
            say(phrases.name.q2Right);
            renderNameControls();
          } else {
            sfxNeutral();
            mood = 'explica';
            say(phrases.name.q2Wrong);
          }
          syncTutorBubble();
        });
      });
      return;
    }

    deck.innerHTML = `
      <div class="mt-ac-card">
        <h3>${nameCfg.doneHeading || '¡Vocabulario listo!'}</h3>
        <p class="mt-muted">${nameCfg.doneDesc}</p>
        <div class="mt-action-row" style="margin-top:14px">
          <button type="button" class="mt-btn-pri" id="mtNameToOperate">¡Ir a Operar! →</button>
        </div>
      </div>
    `;
    deck.querySelector('#mtNameToOperate')?.addEventListener('click', () => {
      sfxStep();
      enterPhase('operate', { fromComplete: true });
    });
  }

  function handleOperateInput(val) {
    if (!prob || !workpad) return;
    if (val === 'del') {
      workpad.backspace();
      sfxStep();
      render();
      return;
    }
    if (val === 'enter') {
      const missing = workpad.getMissingCol();
      if (missing !== null) {
        workpad.selectCol(missing);
        sfxNeutral();
        mood = 'pensando';
        say(phrases.operate.missingCol(COL_FULL[missing] || 'Unidades'));
        render();
        return;
      }
      const rawStr = workpad.getAnswerString();
      if (!rawStr.length) return;
      const num = parseInt(rawStr, 10);
      const ms = performance.now() - probStartTime;
      const ok = num === prob.answer;
      const { engineResult: result } = recordPhaseOutcome({
        engineInstance: engine,
        logger: phaseLog,
        skillId: skill.id,
        phase: 'operate',
        ok,
        ms,
        hints: hintLevel,
      });
      if (onSessionTick) onSessionTick({ ok, skillId: skill.id });

      if (ok) {
        operateSolved += 1;
        operateConsecutiveFails = 0;
        sfxSuccess();
        mood = 'celebrando';
        spawnParticles(container.querySelector('.mt-stage'), '#4ade80', 18);

        if (operateSolved >= OPERATE_TARGET) {
          completedPhases.operate = true;
          engine.markPhaseDone(skill.id, 'show');
          engine.markPhaseDone(skill.id, 'guided');
          engine.markPhaseDone(skill.id, 'solo');
          say(phrases.operate.done);
          operateBanner = {
            kind: 'level_up',
            text: phrases.operate.done,
            options: [{ id: 'to_auto', label: '⚡ Ir a Automatizar →', primary: true }],
          };
          render();
          return;
        }

        say(result.fast ? phrases.operate.correctFast : phrases.operate.correctNext);
        render();
        pendingTimer = setTimeout(() => {
          if (phase === 'operate') {
            startOperateProblem();
            mood = 'explica';
            render();
          }
        }, 950);
        return;
      }

      // Fallo en Operar: diagnóstico amable y alternativa tras 2 fallos seguidos
      operateConsecutiveFails += 1;
      sfxNeutral();
      mood = 'pensando';
      const diag = diagnoseVerticalMistake(prob, workpad);
      const evalFail = evaluateOperateFailure({
        consecutiveFails: operateConsecutiveFails,
        engineResult: result,
        skillId: skill.id,
        fallbackPrereq: config.operate?.fallbackPrereq,
        offerMessage: phrases.operate.twoFailsOffer,
      });

      if (evalFail.showAlternative) {
        say(evalFail.message);
        operateBanner = {
          kind: 'step_back',
          text: evalFail.message,
          options: evalFail.options,
        };
      } else {
        hintLevel = Math.min(prob.hints.length, hintLevel + 1);
        const hint = diag || prob.hints[hintLevel - 1] || config.operate?.hintFallback || 'Empieza por las Unidades.';
        say(phrases.operate.gentleRetry(hint));
      }
      render();
      return;
    }

    if (/^[0-9]$/.test(val)) {
      workpad.inputDigit(val);
      sfxStep();
      render();
    }
  }

  function handleAutomateInput(val) {
    if (autoDone) return;
    const card = autoDeck[autoIdx];
    if (!card) return;

    if (val === 'del') {
      autoInput = autoInput.slice(0, -1);
      sfxStep();
      render();
      return;
    }
    if (val === 'enter') {
      if (!autoInput.length) return;
      const num = parseInt(autoInput, 10);
      const ms = performance.now() - autoStartTime;
      const ok = num === card.a;

      if (!ok) phaseLog.recordFail(1);
      const rev = recordAutomateCardResult({
        engineInstance: engine,
        card,
        ok,
        ms,
        isFirstRound: autoIsFirstRound,
      });
      if (onSessionTick) onSessionTick({ ok, skillId: skill.id });

      autoLastBox = rev?.newBox ?? null;
      if (ok) {
        autoCorrectCount += 1;
        sfxSuccess();
        mood = 'feliz';
        spawnParticles(container.querySelector('.mt-stage'), '#4ade80', 14);
        say(card.ephemeral ? pickPhrase('fastCorrect') : phrases.automate.cardRight(autoLastBox || 2));
      } else {
        sfxNeutral();
        mood = 'explica';
        say(phrases.automate.cardRetry(card.q, card.a));
      }

      autoInput = '';
      if (autoIdx + 1 >= autoDeck.length) {
        autoDone = true;
        completedPhases.automate = true;
        engine.markPhaseDone(skill.id, 'challenge');
        phaseLog.markCompleted();
        if (onRoundComplete?.({ skillId: skill.id, phase: 'automate' })) {
          return;
        }
        sfxLevelUp();
        mood = 'celebrando';
        say(phrases.automate.done);
        render();
      } else {
        autoIdx += 1;
        autoStartTime = performance.now();
        render();
        const nextCard = autoDeck[autoIdx];
        pendingTimer = setTimeout(() => {
          if (phase === 'automate' && !autoDone && nextCard) {
            say(phrases.automate.askCard(nextCard.q));
            syncTutorBubble();
          }
        }, 900);
      }
      return;
    }

    if (/^[0-9]$/.test(val) && autoInput.length < 4) {
      autoInput += val;
      sfxStep();
      render();
    }
  }

  function render() {
    const curState = engine.getSkillState(skill.id);
    const pct = Math.round(curState.mastery * 100);
    const starTxt = curState.endlessTier ? ` · ★${curState.endlessTier}` : '';
    const tabs = [
      { id: 'play', label: '1. Jugar', done: completedPhases.play },
      { id: 'predict', label: '2. Predecir', done: completedPhases.predict },
      { id: 'name', label: '3. Nombrar', done: completedPhases.name },
      { id: 'operate', label: '4. Operar', done: completedPhases.operate || curState.phaseDone.solo },
      { id: 'automate', label: '5. Automatizar', done: completedPhases.automate || curState.phaseDone.challenge },
    ];

    let stageContentHtml = '';
    let deckContentHtml = '';

    if (phase === 'play' || phase === 'predict') {
      stageContentHtml = `<div id="mtAcFusionStage" class="mt-ac-fusion-wrap"></div>`;
      deckContentHtml = `<div id="mtAcDeck"></div>`;
    } else if (phase === 'name') {
      stageContentHtml = `
        <div class="mt-ac-name-split">
          <div id="mtAcFusionStage" class="mt-ac-fusion-wrap"></div>
          <div id="mtAcNameBoard" class="mt-ac-name-board"></div>
        </div>
      `;
      deckContentHtml = `<div id="mtAcDeck"></div>`;
    } else if (phase === 'operate' && showingPaperIntro) {
      stageContentHtml = `
        <div id="intro" class="mt-paper-intro">
          <div class="mt-paper-icon" aria-hidden="true">✏️📓</div>
          <h3>${phrases.paperIntro.title}</h3>
          <p>${phrases.paperIntro.body}</p>
        </div>
      `;
      deckContentHtml = `
        <div class="mt-ac-card">
          <h3>¿Tienes lápiz y papel?</h3>
          <p class="mt-muted">${config.paperIntroNoteHtml || 'No es obligatorio, pero anotar tus pasos en tu cuaderno ayuda a que nunca se te olviden.'}</p>
          <div class="mt-action-row" style="margin-top:14px">
            <button type="button" class="mt-btn-pri" id="mtIntroStartOperate">${phrases.paperIntro.cta}</button>
          </div>
        </div>
      `;
    } else if (phase === 'operate') {
      stageContentHtml = `
        ${renderVisualBoard(prob, 0, { workpad, animateCarry: true })}
        ${operateBanner ? `
          <div class="mt-banner mt-banner-${operateBanner.kind}">
            <p>${operateBanner.text}</p>
            <div class="mt-banner-actions">
              ${operateBanner.options.map((opt, idx) => `
                <button type="button" class="${opt.primary || idx === 0 ? 'mt-btn-pri' : 'mt-btn-sec'}" data-op-opt="${opt.id}" data-op-skill="${opt.skillId || ''}">
                  ${opt.label}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `;
      const hintsVisible = prob.hints.slice(0, hintLevel);
      deckContentHtml = `
        <div class="mt-solo-meta">Operar · Ejercicio ${Math.min(operateSolved + 1, OPERATE_TARGET)} de ${OPERATE_TARGET} · Escribiendo en <strong>${COL_FULL[workpad.activeCol] || 'Unidades'}</strong></div>
        <div class="mt-input-display">${workpad.getDisplayText()}</div>
        ${hintsVisible.length ? `<div class="mt-hints-box">${hintsVisible.map((h, i) => `<div><strong>Pista ${i + 1}:</strong> ${h}</div>`).join('')}</div>` : ''}
        <div class="mt-pad-grid">
          ${['1','2','3','4','5','6','7','8','9','del','0','enter'].map(k =>
            `<button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-op-key="${k}">${k === 'del' ? '⌫' : k === 'enter' ? 'Comprobar' : k}</button>`
          ).join('')}
        </div>
        <div class="mt-action-row" style="margin-top:10px">
          <button type="button" class="mt-btn-sec" id="mtOpHint" ${hintLevel >= prob.hints.length ? 'disabled' : ''}>Pedir pista (${hintLevel}/${prob.hints.length})</button>
          <button type="button" class="mt-btn-sec" id="mtOpBlocks">${config.operate?.blocksBtnLabel || '🧲 Ver con bloques'}</button>
        </div>
      `;
    } else if (phase === 'automate') {
      if (autoDone) {
        stageContentHtml = `
          <div class="mt-paper-intro">
            <div class="mt-paper-icon" aria-hidden="true">🏆✨</div>
            <h3>${config.automate?.doneHeading || `¡Ciclo de ${skill.title} completado!`}</h3>
            <p>Acertaste <strong class="mt-tabular">${autoCorrectCount}/${autoDeck.length}</strong> tarjetas rápidas y actualizaste tus Cajas Leitner.</p>
          </div>
        `;
        deckContentHtml = `
          <div class="mt-ac-card">
            <h3>¿Qué quieres hacer ahora?</h3>
            <div class="mt-action-row" style="margin-top:14px">
              <button type="button" class="mt-btn-pri" id="mtAutoBackMap">← Volver al Mapa</button>
              <button type="button" class="mt-btn-sec" id="mtAutoReplay">🔄 Otra ronda rápida</button>
            </div>
          </div>
        `;
      } else {
        const card = autoDeck[autoIdx] || { q: config.automate?.fallbackQuestion || '', box: 1 };
        stageContentHtml = `
          <div class="mt-visual-wrap">
            <div class="mt-solo-meta">Tarjeta ${autoIdx + 1} de ${autoDeck.length} · ${card.ephemeral ? 'Práctica nueva' : `Caja Leitner ${card.box || 1}`}</div>
            <div class="mt-big-eq mt-tabular">${card.q} = ?</div>
          </div>
        `;
        deckContentHtml = `
          <div class="mt-input-display">${autoInput || '?'}</div>
          <div class="mt-pad-grid">
            ${['1','2','3','4','5','6','7','8','9','del','0','enter'].map(k =>
              `<button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-au-key="${k}">${k === 'del' ? '⌫' : k === 'enter' ? 'Listo' : k}</button>`
            ).join('')}
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="mt-cycle">
        <div class="mt-cycle-top">
          <button type="button" class="mt-btn-ghost" id="mtCycleBack">← Mapa</button>
          <div class="mt-cycle-title">
            <span style="color:${branch.color};font-weight:600">${branch.name}</span>
            <span aria-hidden="true">·</span>
            <strong>${skill.title}</strong>
            <span aria-hidden="true">·</span>
            <span class="mt-tabular">Dominio ${pct}%${starTxt}</span>
          </div>
          <div class="mt-phase-tabs" role="tablist">
            ${tabs.map(t => `
              <button type="button" class="mt-phase-tab ${phase === t.id ? 'active' : ''} ${t.done ? 'done' : ''}" data-ac-phase="${t.id}">
                ${t.label}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="mt-cycle-grid">
          <div class="mt-stage">
            <div class="mt-tutor-row" id="mtAcTutorRow">
              ${renderTutorAvatar(mood, 60)}
              <div class="mt-speech">${tutorMsg}</div>
              <button type="button" class="mt-speak-btn" id="mtAcReplayVoice" title="Escuchar otra vez" aria-label="Escuchar explicación del Profesor">🔊</button>
            </div>
            ${stageContentHtml}
          </div>
          <div class="mt-deck">
            ${deckContentHtml}
          </div>
        </div>
      </div>
    `;

    // Eventos comunes
    container.querySelector('#mtAcReplayVoice')?.addEventListener('click', () => {
      speakText(tutorMsg, true);
    });
    container.querySelector('#mtCycleBack')?.addEventListener('click', () => {
      clearTimer();
      destroyInteractiveEngine();
      stopSpeech();
      if (phaseLog.getActive()) phaseLog.markAbandoned();
      onBack?.();
    });
    container.querySelectorAll('[data-ac-phase]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.acPhase;
        if (target && target !== phase) {
          sfxStep();
          enterPhase(target);
        }
      });
    });

    // Sub-renderers específicos por fase
    if (phase === 'play') {
      syncPlayFooter();
    } else if (phase === 'predict') {
      renderPredictControls();
    } else if (phase === 'name') {
      syncNameSideBoard();
      renderNameControls();
    } else if (phase === 'operate' && showingPaperIntro) {
      container.querySelector('#mtIntroStartOperate')?.addEventListener('click', () => {
        sfxStep();
        markPaperIntroSeen();
        beginOperatePhase();
      });
    } else if (phase === 'operate') {
      bindVerticalWorkpadEvents(container.querySelector('.mt-stage'), workpad, {
        onChange: () => render(),
        onCarryAction: (res) => {
          sfxStep();
          if (res.val > 0) spawnParticles(container.querySelector('.mt-vboard'), '#facc15', 8);
          say(res.message);
          render();
        },
        onBorrowAction: (res) => {
          sfxStep();
          if (res.active) spawnParticles(container.querySelector('.mt-vboard'), '#38bdf8', 8);
          say(res.message);
          render();
        },
      });

      container.querySelectorAll('[data-op-key]').forEach(btn => {
        btn.addEventListener('click', () => handleOperateInput(btn.dataset.opKey));
      });
      container.querySelector('#mtOpHint')?.addEventListener('click', () => {
        if (hintLevel < prob.hints.length) {
          hintLevel += 1;
          phaseLog.recordHint(1);
          mood = 'pensando';
          sfxStep();
          say(prob.hints[hintLevel - 1]);
          render();
        }
      });
      container.querySelector('#mtOpBlocks')?.addEventListener('click', () => {
        sfxStep();
        enterPhase('name');
      });
      container.querySelectorAll('[data-op-opt]').forEach(btn => {
        btn.addEventListener('click', () => {
          const optId = btn.dataset.opOpt;
          sfxStep();
          if (optId === 'to_auto') {
            enterPhase('automate', { fromComplete: true });
          } else if (optId === 'blocks') {
            enterPhase('name');
          } else if (optId === 'prereq') {
            const preId = btn.dataset.opSkill || config.operate?.fallbackPrereq || 'add_no_carry';
            if (phaseLog.getActive()) phaseLog.markAbandoned();
            onSelectSkill?.(preId);
          } else if (optId === 'hint_retry') {
            operateBanner = null;
            hintLevel = prob.hints.length;
            phaseLog.recordHint(1);
            say(prob.hints.join(' '));
            render();
          }
        });
      });
    } else if (phase === 'automate') {
      container.querySelectorAll('[data-au-key]').forEach(btn => {
        btn.addEventListener('click', () => handleAutomateInput(btn.dataset.auKey));
      });
      container.querySelector('#mtAutoBackMap')?.addEventListener('click', () => {
        sfxStep();
        onBack?.();
      });
      container.querySelector('#mtAutoReplay')?.addEventListener('click', () => {
        sfxStep();
        enterPhase('automate');
      });
    }
  }

  function onKey(e) {
    if (!container.isConnected) {
      window.removeEventListener('keydown', onKey);
      return;
    }
    if (phase === 'operate' && !showingPaperIntro) {
      if (e.key >= '0' && e.key <= '9') handleOperateInput(e.key);
      else if (e.key === 'Backspace') handleOperateInput('del');
      else if (e.key === 'ArrowLeft' && workpad) {
        e.preventDefault();
        workpad.selectCol(Math.min(workpad.W - 1, workpad.activeCol + 1));
        render();
      } else if (e.key === 'ArrowRight' && workpad) {
        e.preventDefault();
        workpad.selectCol(Math.max(0, workpad.activeCol - 1));
        render();
      } else if ((e.key === 'ArrowUp' || e.key === '+') && workpad) {
        e.preventDefault();
        container.querySelector('.mt-carry-cta, .mt-borrow-cta')?.click();
      } else if (e.key === 'Enter') {
        handleOperateInput('enter');
      }
    } else if (phase === 'automate' && !autoDone) {
      if (e.key >= '0' && e.key <= '9') handleAutomateInput(e.key);
      else if (e.key === 'Backspace') handleAutomateInput('del');
      else if (e.key === 'Enter') handleAutomateInput('enter');
    }
  }

  window.addEventListener('keydown', onKey);
  enterPhase('play');

  return () => {
    clearTimer();
    destroyInteractiveEngine();
    stopSpeech();
    window.removeEventListener('keydown', onKey);
    if (phaseLog.getActive()) {
      phaseLog.markAbandoned();
    }
  };
}
