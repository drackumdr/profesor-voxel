// Diagnóstico Inicial Visual y Amigable (3–4 preguntas cortas, adaptativo sin frustrar)
// - Si falla, baja de nivel sin insistir ni mostrar mensajes punitivos.
// - Omitible en cualquier momento y repetible desde el Panel de Padres.
// - NUNCA sobrescribe ni reduce el dominio existente de un niño con progreso previo.

import { getSkillById, SKILL_MAP } from './skills.js';
import { engine } from './engine.js';
import { renderVisualBoard } from './cycle.js';
import { pickPhrase } from './phrases.js';
import {
  renderTutorAvatar,
  speakText,
  stopSpeech,
  sfxStep,
  sfxSuccess,
  spawnParticles,
} from './feedback.js';

export const DIAGNOSTIC_ITEMS = Object.freeze([
  {
    level: 0,
    skillId: 'count_10',
    prompt: '¿Cuántos bloques ves en total?',
    spoken: '¿Cuántos bloques ves en total?',
    prob: {
      text: 'Cuenta los bloques',
      answer: 7,
      visual: { kind: 'blocks', groups: [4, 3] },
    },
    options: [6, 7, 8],
    prereqsToUnlock: [],
  },
  {
    level: 1,
    skillId: 'make_10',
    prompt: '¿Cuántos cuadritos faltan para completar 10?',
    spoken: '¿Cuántos cuadritos faltan para completar diez?',
    prob: {
      text: '6 + ? = 10',
      answer: 4,
      visual: { kind: 'tenframe', filled: 6 },
    },
    options: [3, 4, 5],
    prereqsToUnlock: ['count_10'],
  },
  {
    level: 2,
    skillId: 'add_basic',
    prompt: 'Si juntamos estos dos grupos, ¿cuántos hay?',
    spoken: 'Si juntamos siete y cinco, ¿cuántos hay en total?',
    prob: {
      text: '7 + 5 = ?',
      answer: 12,
      visual: { kind: 'blocks', groups: [7, 5] },
    },
    options: [10, 12, 14],
    prereqsToUnlock: ['count_10', 'make_10'],
  },
  {
    level: 3,
    skillId: 'add_no_carry',
    prompt: 'Mira las barras de 10 y las unidades. ¿Qué número forman?',
    spoken: 'Mira las barras de diez y las unidades. ¿Qué número forman tres decenas y siete unidades?',
    prob: {
      text: '23 + 14 = ?',
      answer: 37,
      visual: { kind: 'pv', h: 0, t: 3, o: 7 },
    },
    options: [35, 37, 47],
    prereqsToUnlock: ['count_10', 'make_10', 'pv_tens', 'add_basic'],
  },
  {
    level: 4,
    skillId: 'add_carry_1',
    prompt: '¿Cuánto es 27 + 15 si juntamos 10 unidades en 1 decena?',
    spoken: '¿Cuánto es veintisiete más quince si juntamos diez unidades en una decena?',
    prob: {
      text: '27 + 15 = ?',
      answer: 42,
      visual: { kind: 'pv', h: 0, t: 3, o: 12 },
    },
    options: [32, 42, 52],
    prereqsToUnlock: ['count_10', 'make_10', 'pv_tens', 'add_basic', 'add_no_carry'],
  },
  {
    level: 5,
    skillId: 'mul_groups',
    prompt: 'Hay 3 filas con 4 puntos cada una. ¿Cuántos puntos hay?',
    spoken: 'Hay tres filas con cuatro puntos cada una. ¿Cuántos puntos hay en total?',
    prob: {
      text: '3 × 4 = ?',
      answer: 12,
      visual: { kind: 'array', rows: 3, cols: 4 },
    },
    options: [7, 12, 16],
    prereqsToUnlock: ['count_10', 'make_10', 'pv_tens', 'add_basic', 'add_no_carry', 'add_carry_1'],
  },
]);

export const MAX_DIAGNOSTIC_QUESTIONS = 4;

export function hasExistingProgress(engineInstance = engine) {
  if (!engineInstance?.state) return false;
  if ((engineInstance.state.totalSolved || 0) > 0) return true;
  const skills = engineInstance.state.skills || {};
  return Object.values(skills).some(st => (st?.mastery || 0) > 0 || (st?.attempts || 0) > 0);
}

export function shouldLaunchDiagnosticOnStart(engineInstance = engine) {
  if (!engineInstance?.state) return false;
  if (engineInstance.state.diagnosticDone) return false;
  if (hasExistingProgress(engineInstance)) return false;
  return true;
}

// Motor adaptativo puro del diagnóstico (testeable en Node sin navegador)
export function createDiagnosticSession() {
  let currentLevel = 2; // Arranca en nivel medio-bajo (add_basic)
  const asked = new Set();
  const answers = [];
  let finished = false;

  function pickNextLevel(lastOk) {
    if (answers.length >= MAX_DIAGNOSTIC_QUESTIONS) return null;
    if (lastOk) {
      for (let lv = currentLevel + 1; lv < DIAGNOSTIC_ITEMS.length; lv++) {
        if (!asked.has(lv)) return lv;
      }
      return null;
    } else {
      // Si falla, baja de nivel sin insistir nunca en el nivel fallado
      for (let lv = currentLevel - 1; lv >= 0; lv--) {
        if (!asked.has(lv)) return lv;
      }
      return null;
    }
  }

  return {
    getCurrentItem() {
      if (finished) return null;
      return DIAGNOSTIC_ITEMS[currentLevel] || null;
    },
    getAnswers() {
      return answers.map(a => ({ ...a }));
    },
    isFinished() {
      return finished;
    },
    submitAnswer(choice) {
      if (finished) return { finished: true, nextItem: null };
      const item = DIAGNOSTIC_ITEMS[currentLevel];
      asked.add(currentLevel);
      const ok = Number(choice) === item.prob.answer;
      answers.push({ level: item.level, skillId: item.skillId, choice: Number(choice), ok });

      const nextLv = pickNextLevel(ok);
      if (nextLv === null) {
        finished = true;
        return { ok, finished: true, nextItem: null };
      }
      currentLevel = nextLv;
      return { ok, finished: false, nextItem: DIAGNOSTIC_ITEMS[currentLevel] };
    },
  };
}

// Recorre toda la cadena de prerrequisitos (ancestros directos e indirectos) en el DAG de habilidades
export function collectPrerequisiteAncestors(skillId) {
  const visited = new Set();
  const queue = [...(SKILL_MAP[skillId]?.prereqs || [])];
  while (queue.length > 0) {
    const pid = queue.shift();
    if (!pid || visited.has(pid) || !SKILL_MAP[pid]) continue;
    visited.add(pid);
    for (const parentId of SKILL_MAP[pid].prereqs || []) {
      if (!visited.has(parentId)) queue.push(parentId);
    }
  }
  return Array.from(visited);
}

// Calcula la habilidad sugerida y marca ancestros como `placed` (0% dominio, sin estrellas)
// Regla estricta: NUNCA sobrescribe ni baja habilidades con progreso o intentos reales.
export function applyDiagnosticResults(engineInstance = engine, answers = [], opts = {}) {
  const { skipped = false } = opts;
  const hadProgress = hasExistingProgress(engineInstance);

  if (skipped || !Array.isArray(answers) || answers.length === 0) {
    engineInstance.state.diagnosticDone = true;
    engineInstance.save();
    return {
      skipped: true,
      preservedExistingProgress: hadProgress,
      recommendedSkillId: engineInstance.selectNextSkill().id,
      placedSkills: [],
      unlockedSkills: [],
    };
  }

  const passedLevels = answers.filter(a => a.ok).map(a => a.level);
  const highestPassed = passedLevels.length ? Math.max(...passedLevels) : -1;
  const targetLevel = Math.min(DIAGNOSTIC_ITEMS.length - 1, highestPassed + 1);
  const targetItem = DIAGNOSTIC_ITEMS[targetLevel] || DIAGNOSTIC_ITEMS[0];
  const recommendedSkillId = targetItem.skillId;

  const placedSkills = [];
  // Marca toda la cadena de ancestros de la habilidad ubicada como `placed` (sin inflar dominio ni estrellas).
  // Si el niño ya tenía progreso previo o intentos reales en una habilidad, jamás se toca.
  if (!hadProgress) {
    const ancestors = collectPrerequisiteAncestors(recommendedSkillId);
    for (const ancId of ancestors) {
      const st = engineInstance.state.skills?.[ancId];
      if (st && SKILL_MAP[ancId] && (st.attempts || 0) === 0 && (st.mastery || 0) === 0) {
        st.placed = true;
        placedSkills.push(ancId);
      }
    }
  }

  engineInstance.state.diagnosticDone = true;
  engineInstance.save();

  return {
    skipped: false,
    preservedExistingProgress: hadProgress,
    recommendedSkillId,
    placedSkills,
    unlockedSkills: placedSkills,
  };
}

export function mountDiagnostic(container, opts = {}) {
  const { onFinish, onSkip } = opts;
  const session = createDiagnosticSession();
  let mood = 'anima';
  let resultSummary = null;
  let tutorMsg = `${pickPhrase('welcome')} Vamos a ver 4 dibujos rápidos para elegir el mejor punto de partida. Sin puntos ni presión.`;

  function speakCurrent(item) {
    if (!item) return;
    const base = item.spoken || item.prompt;
    const full = engine.state.readChoices
      ? `${base} Opciones: ${item.options.join(', ')}.`
      : base;
    speakText(full, engine.state.voiceEnabled);
  }

  function render() {
    if (resultSummary) {
      const recSkill = getSkillById(resultSummary.recommendedSkillId);
      const msg = resultSummary.preservedExistingProgress
        ? `¡Listo! Conservamos todo tu progreso anterior. Puedes practicar "${recSkill.title}" o explorar el Mapa.`
        : `¡Listo! Un gran punto de partida para ti es "${recSkill.title}".`;
      container.innerHTML = `
        <section class="mt-diag-shell" aria-label="Resultado del diagnóstico">
          <div class="mt-tutor-row">
            ${renderTutorAvatar('celebra', 66)}
            <div class="mt-speech">${msg}</div>
            <button type="button" class="mt-speak-btn" id="mtDiagReplay" aria-label="Escuchar mensaje">🔊</button>
          </div>
          <div class="mt-paper-intro" style="margin-top:16px">
            <div class="mt-paper-icon" aria-hidden="true">🧭✨</div>
            <h3>Punto de partida sugerido: ${recSkill.title}</h3>
            <p>${recSkill.short}</p>
            <div class="mt-action-row" style="justify-content:center;margin-top:12px">
              <button type="button" class="mt-btn-pri" id="mtDiagGoSkill">Empezar: ${recSkill.title}</button>
              <button type="button" class="mt-btn-sec" id="mtDiagGoMap">Ver el Mapa completo</button>
            </div>
          </div>
        </section>
      `;
      speakText(msg, engine.state.voiceEnabled);
      container.querySelector('#mtDiagReplay')?.addEventListener('click', () => speakText(msg, true));
      container.querySelector('#mtDiagGoSkill')?.addEventListener('click', () => {
        sfxStep();
        onFinish?.({ skillId: recSkill.id, goPractice: true });
      });
      container.querySelector('#mtDiagGoMap')?.addEventListener('click', () => {
        sfxStep();
        onFinish?.({ skillId: recSkill.id, goPractice: false });
      });
      return;
    }

    const item = session.getCurrentItem();
    const stepNum = session.getAnswers().length + 1;
    if (!item) return;

    container.innerHTML = `
      <section class="mt-diag-shell" aria-label="Diagnóstico inicial visual">
        <div class="mt-diag-head">
          <div>
            <h2>🧭 Ubicación rápida (${stepNum} de ${MAX_DIAGNOSTIC_QUESTIONS})</h2>
            <p class="mt-muted">Solo para conocerte mejor. No hay calificación ni errores.</p>
          </div>
          <button type="button" class="mt-btn-ghost" id="mtDiagSkip">Omitir por ahora →</button>
        </div>

        <div class="mt-tutor-row" style="margin-bottom:14px">
          ${renderTutorAvatar(mood, 62)}
          <div class="mt-speech">${item.prompt}</div>
          <button type="button" class="mt-speak-btn" id="mtDiagReplay" aria-label="Escuchar pregunta">🔊</button>
        </div>

        <div class="mt-diag-stage">
          ${renderVisualBoard(item.prob, 0, { hideMarks: true })}
        </div>

        <div class="mt-diag-options">
          ${item.options.map(val => `
            <button type="button" class="mt-diag-opt mt-tabular" data-diag-opt="${val}">${val}</button>
          `).join('')}
        </div>

        <div class="mt-action-row" style="justify-content:center;margin-top:12px">
          <button type="button" class="mt-btn-sec" id="mtDiagReadOpts">🔊 Leer opciones</button>
        </div>
      </section>
    `;

    speakCurrent(item);

    container.querySelector('#mtDiagReplay')?.addEventListener('click', () => {
      speakText(item.spoken || item.prompt, true);
    });
    container.querySelector('#mtDiagReadOpts')?.addEventListener('click', () => {
      speakText(`${item.spoken || item.prompt} Las opciones son: ${item.options.join(', ')}.`, true);
    });
    container.querySelector('#mtDiagSkip')?.addEventListener('click', () => {
      sfxStep();
      stopSpeech();
      applyDiagnosticResults(engine, [], { skipped: true });
      onSkip?.();
    });
    container.querySelectorAll('[data-diag-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.diagOpt);
        const res = session.submitAnswer(val);
        if (res.ok) {
          sfxSuccess();
          mood = 'anima';
          spawnParticles(btn, '#4ade80', 10);
        } else {
          // Totalmente neutro y cálido: baja de nivel sin frustrar ni insistir
          sfxStep();
          mood = 'explica';
        }
        if (res.finished) {
          resultSummary = applyDiagnosticResults(engine, session.getAnswers(), { skipped: false });
        }
        render();
      });
    });
  }

  render();

  return () => {
    stopSpeech();
  };
}
