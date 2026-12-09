// 5 Minijuegos Interactivos de Manipulación — Reto, Modo Infinito y Cuaderno Exprés 3D
// 1) Valor Posicional: Cajas U/D/C + Imán 10→1 + Desagrupar 1→10 + Suma con Canje
// 2) Carrera del Camino: Biomas progresivos + Recta numérica de pista + Turbo de racha
// 3) Cuadrícula de Multiplicación: Arrastrar + Conteo por fila + Tijera Distributiva (A×5 + A×2)
// 4) Flashcards Leitner: Repetición espaciada + Relámpago 60s Infinito + Récords
// 5) Fracciones: Pizza y Barra de Chocolate + Cuchillo Real + Comparador Fantasma + Suma

import { getSkillById, ri, pick } from './skills.js';
import { engine } from './engine.js';
import { createFusionEngine } from './engines/fusion-engine.js';
import {
  renderTutorAvatar,
  speakText,
  stopSpeech,
  sfxSuccess,
  sfxStep,
  sfxNeutral,
  sfxMagnet,
  sfxSlice,
  sfxLevelUp,
  spawnParticles,
} from './feedback.js';

export const MINIGAME_META = {
  place_value:  { id: 'place_value',  title: 'Cajas, Imán y Canje',  skillLabel: 'Valor Posicional', desc: 'Agrupa con el Imán 10→1, desagrupa 1→10 y suma con canje real.' },
  race:         { id: 'race',         title: 'Carrera de Biomas',    skillLabel: 'Suma y Resta',     desc: 'Cruza puentes por biomas con recta numérica visual y turbo.' },
  array_grid:   { id: 'array_grid',   title: 'Cuadrícula y Tijera',  skillLabel: 'Multiplicación',   desc: 'Arrastra grupos, ve saltos por fila y divide en partes fáciles.' },
  flashcards:   { id: 'flashcards',   title: 'Flashcards Leitner',   skillLabel: 'Cálculo Mental',   desc: '5 cajas de repetición espaciada o Relámpago infinito de 60s.' },
  fraction_cut: { id: 'fraction_cut', title: 'Cortar y Repartir',    skillLabel: 'Fracciones',       desc: 'Pizza o barra de chocolate, cuchillo real y comparador visual.' },
};

export const ARCADE_META = [
  { id: 'race',         icon: '🏃', title: 'Maratón Infinito',    short: 'Puentes y biomas sin fin',     speech: 'Arcade: Maratón Infinito.' },
  { id: 'flashcards',   icon: '⚡', title: 'Relámpago 60s',       short: 'Máximo puntaje en 60 segundos', speech: 'Arcade: Relámpago de sesenta segundos.' },
  { id: 'place_value',  icon: '🧲', title: 'Cajas Infinitas',     short: 'Canje 10 a 1 sin parar',       speech: 'Arcade: Cajas Infinitas.' },
  { id: 'array_grid',   icon: '✂️', title: 'Cuadrícula Infinita', short: 'Rectángulos y tijera',         speech: 'Arcade: Cuadrícula Infinita.' },
  { id: 'fraction_cut', icon: '🍕', title: 'Fracciones Infinitas',short: 'Corta pizza y barra sin fin',  speech: 'Arcade: Fracciones Infinitas.' },
];

// =========================================================================
// MINIJUEGO 1: VALOR POSICIONAL — ENVOLTORIO FINO SOBRE fusion-engine.js
// =========================================================================
function mountPlaceValueGame(container, skillId, opts = {}) {
  const { onComplete, onTick, quickMode = false, freePlay = false, arcadeOnly = false, challengeOnly = false } = opts;
  let endless = !freePlay && !challengeOnly && (arcadeOnly || Boolean(opts.endless));
  const useHundreds = freePlay || skillId === 'pv_hundreds' || skillId === 'pv_thousands';
  const ROUNDS = quickMode ? 1 : 4;
  let round = 0;
  let score = 0;
  let target = 0;
  let roundLabel = '';
  let mood = freePlay ? 'explica' : 'animado';
  let msg = '';
  let finished = false;
  let fusion = null;
  let pendingTimer = null;

  function schedule(fn, ms) {
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      fn();
    }, ms);
  }

  function resolveMode() {
    if (freePlay) return 'free';
    return endless ? 'arcade' : 'lesson';
  }

  function buildShell() {
    container.innerHTML = `
      <div class="mt-mg mt-pv-game ${freePlay ? 'mt-freeplay' : ''}">
        <div class="mt-mg-head" id="mtPvHead"></div>
        <div id="mtPvModeSlot"></div>
        <div id="mtPvEngineHost"></div>
        <div class="mt-mg-foot">
          <div class="mt-mg-total">Total en cajas: <strong class="mt-tabular" id="mtPvTotal">0</strong></div>
          <div class="mt-action-row" id="mtPvActions"></div>
        </div>
      </div>
    `;

    const host = container.querySelector('#mtPvEngineHost');
    fusion = createFusionEngine(host, {
      mode: resolveMode(),
      showHundreds: useHundreds,
      showSymbols: true,
      initialState: freePlay ? { h: 0, t: 1, o: 8 } : { h: 0, t: 0, o: 0 },
      onChange: (st) => {
        const totEl = container.querySelector('#mtPvTotal');
        if (totEl) totEl.textContent = String(st.total);
      },
      onFuse: ({ from, targetEl, particleColor }) => {
        if (!freePlay) {
          engine.trackMission('magnet', 1);
          engine.save();
        }
        mood = 'feliz';
        if (from === 'o') msg = '¡Imán activado! 10 unidades se fusionaron en 1 decena.';
        else if (from === 't') msg = '¡10 decenas se fusionaron en 1 centena!';
        else msg = '¡10 centenas se fusionaron en 1 millar!';
        speakText(msg, engine.state.voiceEnabled);
        spawnParticles(targetEl, particleColor, 16);
        syncChrome();
      },
      onExplode: ({ from }) => {
        mood = 'animado';
        if (from === 't') msg = 'Desagrupaste 1 decena en 10 unidades (así funciona el préstamo en la resta).';
        else if (from === 'h') msg = 'Desagrupaste 1 centena en 10 decenas.';
        else msg = 'Desagrupaste 1 millar en 10 centenas.';
        syncChrome();
      },
    });
  }

  function syncChrome() {
    const st = fusion ? fusion.getState() : { total: 0 };
    const best = freePlay ? 0 : (engine.state.highScores?.place_value || 0);

    const headEl = container.querySelector('#mtPvHead');
    if (headEl) {
      headEl.innerHTML = `
        <div class="mt-tutor-row">
          ${renderTutorAvatar(mood, 54)}
          <div class="mt-speech">${msg}</div>
        </div>
        ${!freePlay ? `
          <div class="mt-mg-kpi">
            <span>Objetivo</span>
            <strong class="mt-tabular">${roundLabel}</strong>
            <span class="mt-muted">${endless ? `Infinito · Racha ${score} · Récord ${best}` : `Ronda ${round}/${ROUNDS}`}</span>
          </div>
        ` : ''}
      `;
    }

    const modeSlot = container.querySelector('#mtPvModeSlot');
    if (modeSlot) {
      modeSlot.innerHTML = (!quickMode && !freePlay && !arcadeOnly && !challengeOnly)
        ? `
          <div class="mt-mode-bar">
            <button type="button" class="mt-inline-toggle ${!endless ? 'on' : ''}" id="mtModeChal">Modo Reto (${ROUNDS} rondas)</button>
            <button type="button" class="mt-inline-toggle ${endless ? 'on' : ''}" id="mtModeInf">Modo Infinito (Récord ${best})</button>
          </div>
        `
        : '';
      modeSlot.querySelector('#mtModeChal')?.addEventListener('click', () => {
        endless = false; round = 0; score = 0; finished = false;
        fusion.setOptions({ mode: resolveMode() });
        newRound();
      });
      modeSlot.querySelector('#mtModeInf')?.addEventListener('click', () => {
        endless = true; round = 0; score = 0; finished = false;
        fusion.setOptions({ mode: resolveMode() });
        newRound();
      });
    }

    const totEl = container.querySelector('#mtPvTotal');
    if (totEl) totEl.textContent = String(st.total);

    const actEl = container.querySelector('#mtPvActions');
    if (actEl) {
      actEl.innerHTML = freePlay
        ? `<button type="button" class="mt-btn-sec" id="mtPvClear">🧹 Limpiar mesa</button>`
        : finished
          ? `${!challengeOnly ? `<button type="button" class="mt-btn-sec" id="mtSwitchInf">Seguir en Infinito</button>` : ''}<button type="button" class="mt-btn-pri" id="mtMgDone">Continuar</button>`
          : `<button type="button" class="mt-btn-pri" id="mtPvCheck">Comprobar</button>`;

      actEl.querySelector('#mtPvClear')?.addEventListener('click', () => {
        fusion.clear({ silent: true });
        sfxStep();
        mood = 'explica';
        msg = 'Mesa limpia. Agrega o arrastra bloques para probar el Imán 10→1 y la explosión 1→10.';
        syncChrome();
      });
      actEl.querySelector('#mtSwitchInf')?.addEventListener('click', () => {
        endless = true; finished = false;
        fusion.setOptions({ mode: resolveMode() });
        newRound();
      });
      actEl.querySelector('#mtPvCheck')?.addEventListener('click', check);
      actEl.querySelector('#mtMgDone')?.addEventListener('click', () => onComplete?.({ ok: true }));
    }
  }

  function newRound() {
    round += 1;
    let initH = 0, initT = 0, initO = 0;
    const isCarryChallenge = round >= 2 && (skillId === 'add_carry_1' || skillId === 'pv_tens' || endless);
    if (isCarryChallenge && Math.random() < 0.5) {
      const a = ri(1, 3) * 10 + ri(6, 9);
      const b = ri(1, 3) * 10 + ri(5, 8);
      target = a + b;
      initT = Math.floor(a / 10) + Math.floor(b / 10);
      initO = (a % 10) + (b % 10);
      roundLabel = `${a} + ${b}`;
      msg = `Tienes ${initT}D y ${initO}U (${a} + ${b}). ¡Usa el Imán 10→1 para hacer la llevada!`;
    } else if (skillId === 'count_10' && !endless) {
      target = ri(5, 9);
      roundLabel = `${target}`;
      msg = `Pon ${target} unidades en la caja.`;
    } else if (skillId === 'make_10' && !endless) {
      target = 10;
      initO = ri(2, 7);
      roundLabel = `10`;
      msg = `Completa hasta 10 unidades y usa el Imán para formar 1 decena.`;
    } else if (useHundreds || (endless && round >= 4)) {
      target = ri(1, 3) * 100 + ri(1, 6) * 10 + ri(2, 9);
      roundLabel = `${target}`;
      msg = `Forma ${target} en las cajas. Canjea con el Imán si pasas de 9.`;
    } else {
      target = ri(1, 6) * 10 + ri(2, 9);
      roundLabel = `${target}`;
      msg = `Forma ${target} en las cajas. Si juntas 10 unidades, ¡usa el Imán!`;
    }
    mood = 'animado';
    fusion.setOptions({
      mode: resolveMode(),
      showHundreds: useHundreds || target >= 100,
    });
    fusion.setState({ m: 0, h: initH, t: initT, o: initO }, { silent: true });
    speakText(msg, engine.state.voiceEnabled);
    syncChrome();
  }

  function check() {
    if (freePlay || !fusion) return;
    const st = fusion.getState();
    const cur = st.total;
    const needsCanje = st.needsCarry;
    if (cur === target && !needsCanje) {
      score += 1;
      sfxSuccess();
      mood = 'celebrando';
      engine.recordAttempt(skillId, {
        ok: true,
        ms: 4000,
        hints: 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      if (endless) engine.updateHighScore('place_value', score);
      if (onTick) onTick({ ok: true, skillId });
      spawnParticles(container.querySelector('.mt-pv-game'), '#4ade80', 18);

      if (quickMode) {
        schedule(() => onComplete && onComplete({ ok: true, bonus: true }), 750);
        msg = `¡Perfecto! Formaste ${target} con canje exacto.`;
        syncChrome();
        return;
      }
      if (!endless && round >= ROUNDS) {
        finished = true;
        engine.markPhaseDone(skillId, 'challenge');
        sfxLevelUp();
        msg = '¡Reto superado! Dominas las cajas y el canje 10→1.';
        syncChrome();
      } else {
        msg = `¡Exacto! ${roundLabel} = ${target}. Siguiente desafío…`;
        syncChrome();
        schedule(newRound, 850);
      }
    } else if (cur === target && needsCanje) {
      sfxNeutral();
      mood = 'pensando';
      msg = '¡El valor es correcto, pero primero usa el Imán 10→1 para dejar menos de 10 en cada caja!';
      speakText(msg, engine.state.voiceEnabled);
      syncChrome();
    } else {
      sfxNeutral();
      mood = 'pensando';
      engine.recordAttempt(skillId, {
        ok: false,
        ms: 5000,
        hints: 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      msg = cur < target ? `Llevas ${cur}. Te faltan ${target - cur}.` : `Llevas ${cur}. Quita ${cur - target}.`;
      speakText(msg, engine.state.voiceEnabled);
      syncChrome();
    }
  }

  buildShell();
  if (freePlay) {
    mood = 'explica';
    msg = 'Mesa libre: pon o arrastra bloques, junta 10 para usar el Imán 10→1 o desagrupa 1→10.';
    syncChrome();
  } else {
    newRound();
  }
  return () => {
    if (pendingTimer) clearTimeout(pendingTimer);
    if (fusion) fusion.destroy();
    stopSpeech();
  };
}

// =========================================================================
// MINIJUEGO 2: CARRERA DE BIOMAS (SUMA Y RESTA + RECTA NUMÉRICA + TURBO)
// =========================================================================
function mountRaceGame(container, skillId, opts = {}) {
  const { onComplete, onTick, quickMode = false, arcadeOnly = false, challengeOnly = false } = opts;
  let endless = !challengeOnly && (arcadeOnly || Boolean(opts.endless));
  const STEPS = quickMode ? 1 : 5;
  const BIOMES = [
    { name: 'Pradera Voxel', accent: '#4ade80' },
    { name: 'Bosque Esmeralda', accent: '#38bdf8' },
    { name: 'Montaña Nevada', accent: '#c084fc' },
    { name: 'Torre Dorada', accent: '#facc15' },
  ];
  let pos = 0;
  let totalSteps = 0;
  let streak = 0;
  let prob = null;
  let choices = [];
  let showJumpHint = false;
  let mood = 'animado';
  let msg = '';
  let locked = false;
  let finished = false;
  let startTs = performance.now();

  function makeChoices(ans) {
    const set = new Set([ans]);
    const offsets = [-10, -2, -1, 1, 2, 10, -9, 9, -5, 5];
    while (set.size < 3) {
      const cand = ans + offsets[ri(0, offsets.length - 1)];
      if (cand >= 0 && cand !== ans) set.add(cand);
    }
    return Array.from(set).sort(() => Math.random() - 0.5);
  }

  function nextStep() {
    locked = false;
    showJumpHint = false;
    prob = engine.generateProblem(skillId);
    choices = makeChoices(prob.answer);
    startTs = performance.now();
    mood = 'animado';
    msg = streak >= 3 ? `¡Turbo x${streak}! ¿Cuánto es ${prob.text}?` : `¿Cuánto es ${prob.text}? Elige el puente correcto.`;
    speakText(`¿Cuánto es ${prob.text}?`, engine.state.voiceEnabled);
    render();
  }

  function choose(val, btnEl) {
    if (locked) return;
    const ms = performance.now() - startTs;
    if (val === prob.answer) {
      locked = true;
      pos += 1;
      totalSteps += 1;
      streak += 1;
      sfxSuccess();
      mood = 'feliz';
      spawnParticles(btnEl, '#4ade80', 16);
      engine.recordAttempt(skillId, {
        ok: true,
        ms,
        hints: showJumpHint ? 1 : 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      if (endless) engine.updateHighScore('race', totalSteps);
      if (onTick) onTick({ ok: true, skillId });

      if (quickMode) {
        msg = `¡Puente abierto! ${prob.text} = ${prob.answer}.`;
        render();
        setTimeout(() => onComplete?.({ ok: true, bonus: true }), 650);
        return;
      }

      if (!endless && pos >= STEPS) {
        finished = true;
        engine.markPhaseDone(skillId, 'challenge');
        sfxLevelUp();
        mood = 'celebrando';
        msg = '¡Llegaste a la meta! Carrera ganada.';
        speakText(msg, engine.state.voiceEnabled);
        render();
      } else {
        if (endless && pos >= 5) pos = 0; // pasa al siguiente bioma infinito
        msg = `¡Salto perfecto! ${prob.text} = ${prob.answer}.`;
        render();
        setTimeout(nextStep, 600);
      }
    } else {
      streak = 0;
      showJumpHint = true;
      sfxNeutral();
      mood = 'pensando';
      btnEl.classList.add('mt-wrong-opt');
      engine.recordAttempt(skillId, {
        ok: false,
        ms,
        hints: 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      if (onTick) onTick({ ok: false, skillId });
      msg = prob.hints?.[0] || 'Mira la recta de saltos e intenta otro puente.';
      speakText(msg, engine.state.voiceEnabled);
      render();
    }
  }

  function render() {
    const biome = BIOMES[Math.floor(totalSteps / 5) % BIOMES.length];
    const best = engine.state.highScores?.race || 0;
    const trackLen = quickMode ? 2 : 5;
    const stones = Array.from({ length: trackLen + 1 }, (_, i) => {
      const here = i === pos;
      const done = i < pos;
      const goal = i === trackLen;
      return `<div class="mt-stone ${done ? 'done' : ''} ${here ? 'here' : ''}">${here ? '🏃' : goal ? '🏆' : i + 1}</div>`;
    }).join('<div class="mt-bridge-line"></div>');

    // Recta numérica de pista para suma/resta
    let jumpHintHtml = '';
    if (showJumpHint && prob && (prob.op === '+' || prob.op === '−') && typeof prob.a === 'number' && typeof prob.b === 'number') {
      const tens = Math.floor(prob.b / 10) * 10;
      const ones = prob.b % 10;
      const sign = prob.op === '+' ? 1 : -1;
      const mid = prob.a + sign * tens;
      jumpHintHtml = `
        <div class="mt-race-hint">
          <span>Recta guía:</span>
          <strong class="mt-tabular">${prob.a}</strong>
          ${tens ? `<span>${prob.op}${tens} →</span><strong class="mt-tabular">${mid}</strong>` : ''}
          ${ones ? `<span>${prob.op}${ones} →</span><strong class="mt-tabular">?</strong>` : ''}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="mt-mg mt-race-game">
        <div class="mt-mg-head">
          <div class="mt-tutor-row">
            ${renderTutorAvatar(mood, 54)}
            <div class="mt-speech">${msg}</div>
          </div>
          <div class="mt-mg-kpi">
            <span style="color:${biome.accent}">${biome.name}</span>
            <strong class="mt-tabular">${endless ? `${totalSteps} km` : `${pos}/${STEPS}`}</strong>
            <span class="mt-muted">${streak >= 2 ? `Turbo x${streak}` : `Récord ${best} km`}</span>
          </div>
        </div>

        ${!quickMode && !arcadeOnly && !challengeOnly ? `
          <div class="mt-mode-bar">
            <button type="button" class="mt-inline-toggle ${!endless ? 'on' : ''}" id="mtModeChal">Carrera (${STEPS} puentes)</button>
            <button type="button" class="mt-inline-toggle ${endless ? 'on' : ''}" id="mtModeInf">Maratón Infinito (Récord ${best})</button>
          </div>
        ` : ''}

        <div class="mt-race-track">${stones}</div>

        ${finished ? `
          <div class="mt-mg-finish">
            <h3>¡Meta alcanzada!</h3>
            <div class="mt-action-row" style="justify-content:center">
              ${!challengeOnly ? `<button type="button" class="mt-btn-sec" id="mtSwitchInf">Seguir Maratón Infinito</button>` : ''}
              <button type="button" class="mt-btn-pri" id="mtMgDone">Continuar</button>
            </div>
          </div>
        ` : `
          <div class="mt-race-eq">${prob.text} = ?</div>
          ${jumpHintHtml}
          <div class="mt-bridges">
            ${choices.map(c => `<button type="button" class="mt-bridge-btn mt-tabular" data-val="${c}">${c}</button>`).join('')}
          </div>
        `}
      </div>
    `;

    container.querySelector('#mtModeChal')?.addEventListener('click', () => { endless = false; pos = 0; totalSteps = 0; streak = 0; finished = false; nextStep(); });
    container.querySelector('#mtModeInf')?.addEventListener('click', () => { endless = true; pos = 0; totalSteps = 0; streak = 0; finished = false; nextStep(); });
    container.querySelector('#mtSwitchInf')?.addEventListener('click', () => { endless = true; pos = 0; finished = false; nextStep(); });
    container.querySelectorAll('.mt-bridge-btn').forEach(btn => btn.addEventListener('click', () => choose(Number(btn.dataset.val), btn)));
    container.querySelector('#mtMgDone')?.addEventListener('click', () => onComplete?.({ ok: true }));
  }

  nextStep();
  return () => stopSpeech();
}

// =========================================================================
// MINIJUEGO 3: CUADRÍCULA DE MULTIPLICACIÓN + CONTEO POR FILA + TIJERA DISTRIBUTIVA
// =========================================================================
function mountArrayGridGame(container, skillId, opts = {}) {
  const { onComplete, onTick, quickMode = false, freePlay = false, arcadeOnly = false, challengeOnly = false } = opts;
  let endless = !freePlay && !challengeOnly && (arcadeOnly || Boolean(opts.endless));
  const ROUNDS = quickMode ? 1 : 4;
  let round = 0;
  let score = 0;
  let targetR = 3, targetC = 4;
  let selR = 0, selC = 0;
  let splitCol = 0; // >0 activa la tijera distributiva (ej. 6x7 -> 6x5 + 6x2)
  let dragging = false;
  let mood = freePlay ? 'explica' : 'animado';
  let msg = '';
  let finished = false;

  function newRound() {
    round += 1;
    const maxR = skillId === 'mul_groups' && !endless ? 5 : 8;
    const maxC = skillId === 'mul_groups' && !endless ? 5 : 9;
    targetR = ri(2, maxR);
    targetC = ri(2, maxC);
    selR = 0;
    selC = 0;
    splitCol = 0;
    mood = 'animado';
    msg = `Arrastra en la cuadrícula para agrupar ${targetR} filas × ${targetC} columnas.`;
    speakText(`Forma ${targetR} filas de ${targetC} fichas.`, engine.state.voiceEnabled);
    render();
  }

  function applySelection(r, c) {
    selR = r;
    selC = c;
    if (splitCol >= selC) splitCol = 0;
    updateGridVisual();
  }

  function updateGridVisual() {
    container.querySelectorAll('.mt-gcell').forEach(cell => {
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      const inSel = r <= selR && c <= selC;
      cell.classList.toggle('sel', inSel && (!splitCol || c <= splitCol));
      cell.classList.toggle('sel2', inSel && splitCol > 0 && c > splitCol);
    });
    container.querySelectorAll('.mt-row-skip').forEach(lbl => {
      const r = Number(lbl.dataset.row);
      lbl.textContent = (r <= selR && selC > 0) ? String(r * selC) : '';
    });
    const stat = container.querySelector('#mtGridStat');
    if (stat) {
      if (!selR || !selC) stat.textContent = 'Arrastra o toca la cuadrícula';
      else if (splitCol > 0 && splitCol < selC) {
        const p1 = selR * splitCol, p2 = selR * (selC - splitCol);
        stat.textContent = `(${selR}×${splitCol}) + (${selR}×${selC - splitCol}) = ${p1} + ${p2} = ${p1 + p2}`;
      } else {
        stat.textContent = `${selR} × ${selC} = ${selR * selC}`;
      }
    }
  }

  function snapMagnet() {
    if (freePlay) {
      selR = Math.min(8, selR + 1);
      if (selC === 0) selC = 4;
    } else {
      selR = Math.min(targetR, selR + 1);
      selC = targetC;
    }
    sfxMagnet();
    updateGridVisual();
  }

  function toggleSplit() {
    if (selC < 4) {
      msg = 'Selecciona al menos 4 columnas para partir el grupo con la Tijera.';
      render();
      return;
    }
    splitCol = splitCol ? 0 : (selC > 5 ? 5 : Math.floor(selC / 2));
    sfxSlice();
    msg = splitCol
      ? `¡Propiedad distributiva! Partiste ${selR}×${selC} en (${selR}×${splitCol}) + (${selR}×${selC - splitCol}).`
      : 'Rectángulo completo sin cortes.';
    render();
  }

  function check() {
    if (freePlay) return;
    const matchExact = (selR === targetR && selC === targetC) || (selR === targetC && selC === targetR);
    if (matchExact) {
      score += 1;
      sfxSuccess();
      mood = 'feliz';
      engine.recordAttempt(skillId, {
        ok: true,
        ms: 4000,
        hints: 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      if (endless) engine.updateHighScore('array_grid', score);
      if (onTick) onTick({ ok: true, skillId });
      spawnParticles(container.querySelector('.mt-grid-stage'), '#c084fc', 16);

      if (quickMode) {
        msg = `¡Exacto! ${targetR} × ${targetC} = ${targetR * targetC}.`;
        render();
        setTimeout(() => onComplete?.({ ok: true, bonus: true }), 700);
        return;
      }

      if (!endless && round >= ROUNDS) {
        finished = true;
        engine.markPhaseDone(skillId, 'challenge');
        sfxLevelUp();
        mood = 'celebrando';
        msg = `¡Dominado! ${targetR} × ${targetC} = ${targetR * targetC}.`;
        render();
      } else {
        msg = `¡Exacto! ${selR} × ${selC} = ${selR * selC}. Siguiente…`;
        render();
        setTimeout(newRound, 850);
      }
    } else {
      sfxNeutral();
      mood = 'pensando';
      engine.recordAttempt(skillId, {
        ok: false,
        ms: 5000,
        hints: 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      msg = `Tienes ${selR} × ${selC}. Queremos ${targetR} filas y ${targetC} columnas.`;
      speakText(msg, engine.state.voiceEnabled);
      render();
    }
  }

  function render() {
    const ROWS = 8, COLS = 9;
    const best = freePlay ? 0 : (engine.state.highScores?.array_grid || 0);
    let gridHtml = '';
    for (let r = 1; r <= ROWS; r++) {
      for (let c = 1; c <= COLS; c++) {
        const inSel = r <= selR && c <= selC;
        const cls = inSel ? (splitCol > 0 && c > splitCol ? 'sel2' : 'sel') : '';
        gridHtml += `<div class="mt-gcell ${cls}" data-r="${r}" data-c="${c}"></div>`;
      }
      const skipTxt = (r <= selR && selC > 0) ? String(r * selC) : '';
      gridHtml += `<div class="mt-row-skip mt-tabular" data-row="${r}">${skipTxt}</div>`;
    }

    container.innerHTML = `
      <div class="mt-mg mt-array-game ${freePlay ? 'mt-freeplay' : ''}">
        <div class="mt-mg-head">
          <div class="mt-tutor-row">
            ${renderTutorAvatar(mood, 54)}
            <div class="mt-speech">${msg}</div>
          </div>
          ${!freePlay ? `
            <div class="mt-mg-kpi">
              <span>Agrupa</span>
              <strong class="mt-tabular">${targetR} × ${targetC}</strong>
              <span class="mt-muted">${endless ? `Infinito · ${score} · Récord ${best}` : `Ronda ${round}/${ROUNDS}`}</span>
            </div>
          ` : ''}
        </div>

        ${!quickMode && !freePlay && !arcadeOnly && !challengeOnly ? `
          <div class="mt-mode-bar">
            <button type="button" class="mt-inline-toggle ${!endless ? 'on' : ''}" id="mtModeChal">Reto (${ROUNDS} rondas)</button>
            <button type="button" class="mt-inline-toggle ${endless ? 'on' : ''}" id="mtModeInf">Infinito (Récord ${best})</button>
          </div>
        ` : ''}

        <div class="mt-grid-stage" id="mtGridStage" style="grid-template-columns: repeat(${COLS}, 1fr) 34px">
          ${gridHtml}
        </div>

        <div class="mt-mg-foot">
          <div id="mtGridStat" class="mt-mg-total mt-tabular">${selR && selC ? `${selR} × ${selC} = ${selR * selC}` : 'Arrastra sobre la cuadrícula'}</div>
          <div class="mt-action-row">
            ${!finished ? `<button type="button" class="mt-btn-sec" id="mtGridMagnet">🧲 Imán (+1 fila)</button>` : ''}
            ${!finished ? `<button type="button" class="mt-btn-sec" id="mtGridSplit">✂️ ${splitCol ? 'Unir' : 'Partir en 2'}</button>` : ''}
            ${freePlay
              ? `<button type="button" class="mt-btn-sec" id="mtGridClear">🧹 Limpiar</button>`
              : finished
                ? `${!challengeOnly ? `<button type="button" class="mt-btn-sec" id="mtSwitchInf">Seguir Infinito</button>` : ''}<button type="button" class="mt-btn-pri" id="mtMgDone">Continuar</button>`
                : `<button type="button" class="mt-btn-pri" id="mtGridCheck">Comprobar grupo</button>`
            }
          </div>
        </div>
      </div>
    `;

    container.querySelector('#mtModeChal')?.addEventListener('click', () => { endless = false; round = 0; score = 0; finished = false; newRound(); });
    container.querySelector('#mtModeInf')?.addEventListener('click', () => { endless = true; round = 0; score = 0; finished = false; newRound(); });
    container.querySelector('#mtSwitchInf')?.addEventListener('click', () => { endless = true; finished = false; newRound(); });

    const stage = container.querySelector('#mtGridStage');
    const pickCell = (clientX, clientY) => {
      const el = document.elementFromPoint(clientX, clientY);
      if (el && el.classList.contains('mt-gcell')) applySelection(Number(el.dataset.r), Number(el.dataset.c));
    };
    stage?.addEventListener('pointerdown', e => {
      dragging = true;
      stage.setPointerCapture?.(e.pointerId);
      pickCell(e.clientX, e.clientY);
      sfxStep();
    });
    stage?.addEventListener('pointermove', e => { if (dragging) pickCell(e.clientX, e.clientY); });
    stage?.addEventListener('pointerup', () => { dragging = false; });

    container.querySelector('#mtGridMagnet')?.addEventListener('click', snapMagnet);
    container.querySelector('#mtGridSplit')?.addEventListener('click', toggleSplit);
    container.querySelector('#mtGridClear')?.addEventListener('click', () => {
      selR = 0; selC = 0; splitCol = 0;
      sfxStep();
      mood = 'explica';
      msg = 'Cuadrícula limpia. Arrastra para armar cualquier rectángulo y córtalo con la Tijera.';
      render();
    });
    container.querySelector('#mtGridCheck')?.addEventListener('click', check);
    container.querySelector('#mtMgDone')?.addEventListener('click', () => onComplete?.({ ok: true }));
  }

  if (freePlay) {
    selR = 3; selC = 6; splitCol = 0;
    mood = 'explica';
    msg = 'Mesa libre: arrastra para formar grupos y usa la Tijera para partir el rectángulo en dos.';
    render();
  } else {
    newRound();
  }
  return () => stopSpeech();
}

// =========================================================================
// MINIJUEGO 4: FLASHCARDS LEITNER + RELÁMPAGO 60s INFINITO
// =========================================================================
function mountFlashcardsGame(container, skillId, opts = {}) {
  const { onComplete, onTick, quickMode = false, arcadeOnly = false, leitnerOnly = false, initialBlitz = false } = opts;
  const TARGET_CARDS = quickMode ? 3 : 8;
  let blitzMode = !leitnerOnly && (arcadeOnly || Boolean(initialBlitz)); // Relámpago 60s infinito
  let blitzEndTs = blitzMode ? performance.now() + 60000 : 0;
  let doneCount = 0;
  let score = 0;
  let streak = 0;
  let card = null;
  let inputVal = '';
  let cardStart = performance.now();
  let lastMove = '';
  let mood = 'animado';
  let rhythmMs = 7000;
  let rafId = null;
  let finished = false;

  function loadCard() {
    card = engine.getNextFlashcard(skillId);
    inputVal = '';
    cardStart = performance.now();
    mood = 'animado';
    render();
    startBar();
  }

  function startBar() {
    if (rafId) cancelAnimationFrame(rafId);
    const loop = () => {
      if (finished) return;
      if (blitzMode) {
        const left = Math.max(0, blitzEndTs - performance.now());
        const clk = container.querySelector('#mtBlitzClock');
        if (clk) clk.textContent = `${Math.ceil(left / 1000)}s`;
        const bar = container.querySelector('#mtRhythmFill');
        if (bar) bar.style.transform = `scaleX(${left / 60000})`;
        if (left <= 0) {
          finished = true;
          engine.updateHighScore('flashcards', score);
          sfxLevelUp();
          mood = 'celebrando';
          render();
          return;
        }
        rafId = requestAnimationFrame(loop);
      } else {
        const bar = container.querySelector('#mtRhythmFill');
        if (!bar) return;
        const elapsed = performance.now() - cardStart;
        const pct = Math.max(0, 100 - (elapsed / rhythmMs) * 100);
        bar.style.transform = `scaleX(${pct / 100})`;
        if (pct > 0) rafId = requestAnimationFrame(loop);
      }
    };
    rafId = requestAnimationFrame(loop);
  }

  function submit() {
    if (!inputVal.length || !card || finished) return;
    if (rafId && !blitzMode) cancelAnimationFrame(rafId);
    const val = parseInt(inputVal, 10);
    const ms = performance.now() - cardStart;
    const ok = val === card.a;
    const res = engine.reviewFlashcard(card.id, ok, ms, { affectsMastery: !blitzMode });
    if (onTick) onTick({ ok, skillId: card.skillId });

    doneCount += 1;
    if (ok) {
      streak += 1;
      score += 10 + Math.min(streak, 5) * 2;
      if (blitzMode) engine.updateHighScore('flashcards', score);
      sfxSuccess();
      mood = 'feliz';
      lastMove = blitzMode
        ? `¡Bien! +${10 + Math.min(streak, 5) * 2} pts${streak >= 3 ? ` · Combo x${streak}` : ''} (Arcade).`
        : `¡Bien! Caja ${res.prevBox} → Caja ${res.newBox}${streak >= 3 ? ` · Combo x${streak}` : ''}.`;
      spawnParticles(container.querySelector('.mt-fc-card'), '#facc15', 14);
    } else {
      streak = 0;
      sfxNeutral();
      mood = 'pensando';
      lastMove = blitzMode
        ? `${card.q} = ${card.a}. ¡Sigue en Relámpago! (Sin afectar tu dominio.)`
        : `${card.q} = ${card.a}. Regresa a Caja 1 para reforzarla pronto.`;
    }

    if (!blitzMode && doneCount >= TARGET_CARDS) {
      if (quickMode) {
        finished = true;
        render();
        setTimeout(() => onComplete?.({ ok: true, bonus: true }), 650);
        return;
      }
      if (skillId) engine.markPhaseDone(skillId, 'challenge');
      sfxLevelUp();
      mood = 'celebrando';
      finished = true;
      render();
    } else {
      render();
      setTimeout(() => { if (!finished) loadCard(); }, ok ? 380 : 1100);
    }
  }

  function handleKey(k) {
    if (finished) return;
    if (k === 'del') inputVal = inputVal.slice(0, -1);
    else if (k === 'enter') { submit(); return; }
    else if (inputVal.length < 4 && /^[0-9]$/.test(k)) {
      inputVal += k;
      sfxStep();
    }
    const disp = container.querySelector('#mtFcDisp');
    if (disp) disp.textContent = inputVal || '?';
  }

  function onKeyDown(e) {
    if (!container.isConnected) { window.removeEventListener('keydown', onKeyDown); return; }
    if (e.key >= '0' && e.key <= '9') handleKey(e.key);
    else if (e.key === 'Backspace') handleKey('del');
    else if (e.key === 'Enter') handleKey('enter');
  }
  window.addEventListener('keydown', onKeyDown);

  function render() {
    const boxes = engine.getLeitnerSummary();
    const best = engine.state.highScores?.flashcards || 0;
    container.innerHTML = `
      <div class="mt-mg mt-fc-game">
        <div class="mt-mg-head">
          <div class="mt-tutor-row">
            ${renderTutorAvatar(mood, 54)}
            <div class="mt-speech">${lastMove || 'Responde con ritmo. Las tarjetas dominadas suben de caja.'}</div>
          </div>
          <div class="mt-mg-kpi">
            <span>${blitzMode ? 'Tiempo' : 'Racha'}</span>
            <strong class="mt-tabular" id="mtBlitzClock">${blitzMode ? `${Math.max(0, Math.ceil((blitzEndTs - performance.now()) / 1000))}s` : streak}</strong>
            <span class="mt-muted">${blitzMode ? `Puntos ${score} · Récord ${best}` : `${doneCount}/${TARGET_CARDS}`}</span>
          </div>
        </div>

        ${!quickMode && !arcadeOnly && !leitnerOnly ? `
          <div class="mt-mode-bar">
            <button type="button" class="mt-inline-toggle ${!blitzMode ? 'on' : ''}" id="mtFcNormal">Repaso Leitner (${TARGET_CARDS})</button>
            <button type="button" class="mt-inline-toggle ${blitzMode ? 'on' : ''}" id="mtFcBlitz">⚡ Relámpago 60s (Récord ${best})</button>
          </div>
        ` : ''}

        ${!blitzMode ? `
          <div class="mt-leitner-strip">
            ${boxes.map((cnt, i) => `
              <div class="mt-lbox ${card && card.box === i + 1 ? 'active' : ''}">
                <span>Caja ${i + 1}</span>
                <strong class="mt-tabular">${cnt}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${finished ? `
          <div class="mt-mg-finish">
            <h3>${blitzMode ? `¡Relámpago terminado: ${score} pts!` : '¡Ronda Leitner completada!'}</h3>
            <p>${blitzMode ? 'Modo Arcade Relámpago: tus cajas Leitner y tu barra de dominio quedaron intactas.' : `Tu mazo de ${engine.state.leitner.length} tarjetas se ajustó automáticamente.`}</p>
            <div class="mt-action-row" style="justify-content:center">
              <button type="button" class="mt-btn-sec" id="mtFcAgain">Otra ronda</button>
              <button type="button" class="mt-btn-pri" id="mtMgDone">Continuar</button>
            </div>
          </div>
        ` : `
          <div class="mt-fc-layout">
            <div class="mt-fc-card">
              <div class="mt-fc-meta">Caja ${card.box} · ${getSkillById(card.skillId).short}</div>
              <div class="mt-fc-q">${card.q}</div>
              <div class="mt-input-display" id="mtFcDisp">${inputVal || '?'}</div>
              <div class="mt-rhythm-bar"><div id="mtRhythmFill" class="mt-rhythm-fill"></div></div>
            </div>
            <div class="mt-pad-grid">
              ${['1','2','3','4','5','6','7','8','9','del','0','enter'].map(k =>
                `<button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-k="${k}">${k === 'del' ? '⌫' : k === 'enter' ? 'OK' : k}</button>`
              ).join('')}
            </div>
          </div>
        `}
      </div>
    `;

    container.querySelector('#mtFcNormal')?.addEventListener('click', () => {
      blitzMode = false; doneCount = 0; score = 0; streak = 0; finished = false; loadCard();
    });
    container.querySelector('#mtFcBlitz')?.addEventListener('click', () => {
      blitzMode = true; blitzEndTs = performance.now() + 60000; doneCount = 0; score = 0; streak = 0; finished = false; loadCard();
    });
    container.querySelector('#mtFcAgain')?.addEventListener('click', () => {
      doneCount = 0; score = 0; streak = 0; finished = false;
      if (blitzMode) blitzEndTs = performance.now() + 60000;
      loadCard();
    });
    container.querySelectorAll('.mt-pkey').forEach(b => b.addEventListener('click', () => handleKey(b.dataset.k)));
    container.querySelector('#mtMgDone')?.addEventListener('click', () => onComplete?.({ ok: true }));
  }

  loadCard();
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown);
    stopSpeech();
  };
}

// =========================================================================
// MINIJUEGO 5: FRACCIONES — PIZZA Y BARRA DE CHOCOLATE + CUCHILLO + FANTASMA
// =========================================================================
function mountFractionCutGame(container, skillId, opts = {}) {
  const { onComplete, onTick, quickMode = false, freePlay = false, arcadeOnly = false, challengeOnly = false } = opts;
  let endless = !freePlay && !challengeOnly && (arcadeOnly || Boolean(opts.endless));
  const ROUNDS = quickMode ? 1 : 4;
  let round = 0;
  let score = 0;
  let shape = 'pizza'; // 'pizza' | 'bar'
  let targetNum = 1, targetDen = 2;
  let targetLabel = '1/2';
  let cuts = 1;
  let selected = new Set();
  let showGhost = false;
  let mood = freePlay ? 'explica' : 'animado';
  let msg = '';
  let finished = false;

  const PRESETS = [
    [1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [2, 5], [3, 5], [2, 6], [5, 6], [3, 8], [5, 8],
  ];

  function newRound() {
    round += 1;
    cuts = 1;
    selected = new Set();
    showGhost = false;

    if ((skillId === 'frac_add' || (endless && round % 3 === 0)) && Math.random() < 0.55) {
      const den = pick([4, 6, 8]);
      const n1 = ri(1, Math.floor(den / 2));
      const n2 = ri(1, den - n1);
      targetNum = n1 + n2;
      targetDen = den;
      targetLabel = `${n1}/${den} + ${n2}/${den}`;
      msg = `Corta en ${den} partes iguales y sirve la suma ${targetLabel}.`;
    } else {
      const [n, d] = pick(PRESETS);
      targetNum = n;
      targetDen = d;
      targetLabel = `${n}/${d}`;
      msg = `Corta con el cuchillo en ${d} partes iguales (o una fracción equivalente) y sirve ${targetLabel}.`;
    }
    mood = 'animado';
    speakText(msg, engine.state.voiceEnabled);
    render();
  }

  function cutTo(n) {
    cuts = n;
    selected = new Set();
    sfxSlice();
    render();
  }

  function toggleSlice(i) {
    if (cuts === 1) {
      msg = '¡Primero corta con el cuchillo!';
      sfxNeutral();
      render();
      return;
    }
    if (selected.has(i)) selected.delete(i);
    else selected.add(i);
    sfxStep();
    render();
  }

  function check() {
    if (freePlay) return;
    const ok = selected.size > 0 && selected.size * targetDen === targetNum * cuts;
    if (ok) {
      score += 1;
      sfxSuccess();
      mood = 'feliz';
      engine.recordAttempt(skillId, {
        ok: true,
        ms: 4000,
        hints: showGhost ? 1 : 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      if (endless) engine.updateHighScore('fraction_cut', score);
      if (onTick) onTick({ ok: true, skillId });
      spawnParticles(container.querySelector('.mt-frac-visual'), '#f472b6', 16);

      if (quickMode) {
        msg = `¡Excelente! ${selected.size}/${cuts} equivale a ${targetLabel}.`;
        render();
        setTimeout(() => onComplete?.({ ok: true, bonus: true }), 700);
        return;
      }

      if (!endless && round >= ROUNDS) {
        finished = true;
        engine.markPhaseDone(skillId, 'challenge');
        sfxLevelUp();
        mood = 'celebrando';
        msg = `¡Perfecto! Serviste ${selected.size}/${cuts}. Dominas las fracciones.`;
        render();
      } else {
        const eqNote = cuts !== targetDen ? ' (¡fracción equivalente!)' : '';
        msg = `¡Muy bien! ${selected.size}/${cuts} = ${targetLabel}${eqNote}.`;
        render();
        setTimeout(newRound, 900);
      }
    } else {
      showGhost = true;
      sfxNeutral();
      mood = 'pensando';
      engine.recordAttempt(skillId, {
        ok: false,
        ms: 5000,
        hints: 0,
        mode: endless ? 'arcade' : (quickMode ? 'world_3d' : 'minigame'),
        affectsMastery: !endless,
      });
      msg = `Activa la guía visual: queremos cubrir el mismo tamaño que ${targetLabel}.`;
      speakText(msg, engine.state.voiceEnabled);
      render();
    }
  }

  function render() {
    const best = freePlay ? 0 : (engine.state.highScores?.fraction_cut || 0);
    let visualHtml = '';

    if (shape === 'pizza') {
      const ghostRatio = targetNum / targetDen;
      const gAngle = ghostRatio * Math.PI * 2 - Math.PI / 2;
      const gx = 110 + 92 * Math.cos(gAngle), gy = 110 + 92 * Math.sin(gAngle);
      const gLarge = ghostRatio > 0.5 ? 1 : 0;
      const ghostSvg = !freePlay && showGhost
        ? `<path d="M110,110 L110,18 A92,92 0 ${gLarge},1 ${gx.toFixed(1)},${gy.toFixed(1)} Z" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" stroke-width="2" stroke-dasharray="5 4" pointer-events="none"/>`
        : '';

      const slicesSvg = cuts === 1
        ? `<circle cx="110" cy="110" r="94" fill="#d97706" stroke="#fbbf24" stroke-width="6"/><circle cx="110" cy="110" r="82" fill="#f59e0b"/>`
        : Array.from({ length: cuts }, (_, i) => {
            const a0 = (i * 2 * Math.PI) / cuts - Math.PI / 2;
            const a1 = ((i + 1) * 2 * Math.PI) / cuts - Math.PI / 2;
            const mid = (a0 + a1) / 2;
            const sel = selected.has(i);
            const ox = sel ? Math.cos(mid) * 9 : 0;
            const oy = sel ? Math.sin(mid) * 9 : 0;
            const x1 = 110 + 86 * Math.cos(a0), y1 = 110 + 86 * Math.sin(a0);
            const x2 = 110 + 86 * Math.cos(a1), y2 = 110 + 86 * Math.sin(a1);
            const large = a1 - a0 > Math.PI ? 1 : 0;
            return `<g class="mt-slice ${sel ? 'served' : ''}" data-slice="${i}" transform="translate(${ox.toFixed(1)},${oy.toFixed(1)})">
              <path d="M110,110 L${x1.toFixed(1)},${y1.toFixed(1)} A86,86 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z"
                fill="${sel ? '#f472b6' : '#f59e0b'}" stroke="#0f172a" stroke-width="2.6"/>
            </g>`;
          }).join('');

      visualHtml = `<svg viewBox="0 0 220 220" width="206" height="206" class="mt-frac-visual">${slicesSvg}${ghostSvg}</svg>`;
    } else {
      const ghostW = ((targetNum / targetDen) * 100).toFixed(1);
      visualHtml = `
        <div class="mt-choc-wrap mt-frac-visual">
          ${!freePlay && showGhost ? `<div class="mt-choc-ghost" style="width:${ghostW}%">Guía ${targetLabel}</div>` : ''}
          <div class="mt-choc-bar">
            ${Array.from({ length: cuts }, (_, i) => `
              <button type="button" class="mt-choc-piece ${selected.has(i) ? 'served' : ''}" data-slice="${i}">
                ${cuts === 1 ? 'Barra entera' : `1/${cuts}`}
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="mt-mg mt-frac-game ${freePlay ? 'mt-freeplay' : ''}">
        <div class="mt-mg-head">
          <div class="mt-tutor-row">
            ${renderTutorAvatar(mood, 54)}
            <div class="mt-speech">${msg}</div>
          </div>
          ${!freePlay ? `
            <div class="mt-mg-kpi">
              <span>Servir</span>
              <strong class="mt-tabular">${targetLabel}</strong>
              <span class="mt-muted">${endless ? `Infinito · ${score} · Récord ${best}` : `Ronda ${round}/${ROUNDS}`}</span>
            </div>
          ` : ''}
        </div>

        <div class="mt-mode-bar">
          ${!quickMode && !freePlay && !arcadeOnly && !challengeOnly ? `
            <button type="button" class="mt-inline-toggle ${!endless ? 'on' : ''}" id="mtModeChal">Reto (${ROUNDS})</button>
            <button type="button" class="mt-inline-toggle ${endless ? 'on' : ''}" id="mtModeInf">Infinito (Récord ${best})</button>
          ` : ''}
          <button type="button" class="mt-inline-toggle ${shape === 'pizza' ? 'on' : ''}" id="mtShapePizza">🍕 Pizza</button>
          <button type="button" class="mt-inline-toggle ${shape === 'bar' ? 'on' : ''}" id="mtShapeBar">🍫 Barra</button>
          ${!freePlay ? `<button type="button" class="mt-inline-toggle ${showGhost ? 'on' : ''}" id="mtToggleGhost">👁️ Guía visual</button>` : ''}
        </div>

        <div class="mt-frac-stage">
          <div class="mt-knife-panel">
            <div class="mt-knife-title">🔪 Cuchillo: elige cortes iguales</div>
            <div class="mt-knife-btns">
              ${[2, 3, 4, 5, 6, 8, 10, 12].map(n => `
                <button type="button" class="mt-knife-btn ${cuts === n ? 'active' : ''}" data-cut="${n}">${n}</button>
              `).join('')}
            </div>
            <div class="mt-frac-meter">Servido: <strong class="mt-tabular">${selected.size}/${cuts}</strong></div>
          </div>
          ${visualHtml}
        </div>

        <div class="mt-mg-foot">
          <div class="mt-muted">${freePlay ? 'Corta en partes iguales y toca porciones para descubrir fracciones.' : 'Toca las porciones cortadas para servirlas. ¡Acepta fracciones equivalentes!'}</div>
          <div class="mt-action-row">
            ${freePlay
              ? `<button type="button" class="mt-btn-sec" id="mtFracClear">🧹 Limpiar mesa</button>`
              : finished
                ? `${!challengeOnly ? `<button type="button" class="mt-btn-sec" id="mtSwitchInf">Seguir Infinito</button>` : ''}<button type="button" class="mt-btn-pri" id="mtMgDone">Continuar</button>`
                : `<button type="button" class="mt-btn-pri" id="mtFracCheck">Servir plato</button>`
            }
          </div>
        </div>
      </div>
    `;

    container.querySelector('#mtModeChal')?.addEventListener('click', () => { endless = false; round = 0; score = 0; finished = false; newRound(); });
    container.querySelector('#mtModeInf')?.addEventListener('click', () => { endless = true; round = 0; score = 0; finished = false; newRound(); });
    container.querySelector('#mtSwitchInf')?.addEventListener('click', () => { endless = true; finished = false; newRound(); });
    container.querySelector('#mtShapePizza')?.addEventListener('click', () => { shape = 'pizza'; render(); });
    container.querySelector('#mtShapeBar')?.addEventListener('click', () => { shape = 'bar'; render(); });
    container.querySelector('#mtToggleGhost')?.addEventListener('click', () => { showGhost = !showGhost; render(); });
    container.querySelectorAll('[data-cut]').forEach(b => b.addEventListener('click', () => cutTo(Number(b.dataset.cut))));
    container.querySelectorAll('[data-slice]').forEach(g => g.addEventListener('click', () => toggleSlice(Number(g.dataset.slice))));
    container.querySelector('#mtFracClear')?.addEventListener('click', () => {
      cuts = 1;
      selected = new Set();
      sfxStep();
      mood = 'explica';
      msg = 'Mesa limpia. Usa el Cuchillo para elegir en cuántas partes iguales cortar.';
      render();
    });
    container.querySelector('#mtFracCheck')?.addEventListener('click', check);
    container.querySelector('#mtMgDone')?.addEventListener('click', () => onComplete?.({ ok: true }));
  }

  if (freePlay) {
    cuts = 4;
    selected = new Set([0]);
    showGhost = false;
    mood = 'explica';
    msg = 'Mesa libre: cambia entre Pizza o Barra, corta con el Cuchillo y toca porciones para explorar.';
    render();
  } else {
    newRound();
  }
  return () => stopSpeech();
}

export function mountMinigame(container, gameId, skillId, callbacks = {}) {
  const effectiveGame = gameId || getSkillById(skillId)?.minigame || 'race';
  if (effectiveGame === 'place_value') return mountPlaceValueGame(container, skillId || 'pv_tens', callbacks);
  if (effectiveGame === 'array_grid') return mountArrayGridGame(container, skillId || 'mul_groups', callbacks);
  if (effectiveGame === 'flashcards') return mountFlashcardsGame(container, skillId || 'mental_doubles', callbacks);
  if (effectiveGame === 'fraction_cut') return mountFractionCutGame(container, skillId || 'frac_unit', callbacks);
  return mountRaceGame(container, skillId || 'add_carry_1', callbacks);
}
