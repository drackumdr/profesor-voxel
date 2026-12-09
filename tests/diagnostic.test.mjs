import test from 'node:test';
import assert from 'node:assert/strict';

import { AdaptiveEngine, STORAGE_KEY } from '../tutor/engine.js';
import {
  DIAGNOSTIC_ITEMS,
  MAX_DIAGNOSTIC_QUESTIONS,
  createDiagnosticSession,
  hasExistingProgress,
  shouldLaunchDiagnosticOnStart,
  collectPrerequisiteAncestors,
  applyDiagnosticResults,
} from '../tutor/diagnostic.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('Diagnóstico baja de nivel al fallar, no insiste y termina en 3–4 preguntas cortas', () => {
  const session = createDiagnosticSession();
  const seenLevels = [];

  const q1 = session.getCurrentItem();
  assert.equal(q1.level, 2);
  seenLevels.push(q1.level);

  const r1 = session.submitAnswer(999);
  assert.equal(r1.ok, false);
  assert.equal(r1.finished, false);
  assert.equal(r1.nextItem.level, 1, 'al fallar debe bajar de nivel');
  seenLevels.push(r1.nextItem.level);

  const r2 = session.submitAnswer(999);
  assert.equal(r2.ok, false);
  assert.equal(r2.finished, false);
  assert.equal(r2.nextItem.level, 0);
  seenLevels.push(r2.nextItem.level);

  const r3 = session.submitAnswer(999);
  assert.equal(r3.ok, false);
  assert.equal(r3.finished, true);
  assert.equal(session.isFinished(), true);
  assert.equal(new Set(seenLevels).size, seenLevels.length, 'nunca debe repetir una pregunta ya fallada');
  assert.ok(session.getAnswers().length >= 3 && session.getAnswers().length <= MAX_DIAGNOSTIC_QUESTIONS);
});

test('Ítem 1 (Ubicada): marca como placed TODA la cadena de ancestros con 0% dominio, 0 estrellas y desbloquea destino', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  // Cadena completa de ancestros de add_carry_1: add_no_carry -> (add_basic, pv_tens) -> make_10 -> count_10
  const ancestors = collectPrerequisiteAncestors('add_carry_1');
  assert.deepEqual(
    ancestors.slice().sort(),
    ['add_basic', 'add_no_carry', 'count_10', 'make_10', 'pv_tens']
  );

  // Niño nuevo acierta nivel 2 (add_basic) y nivel 3 (add_no_carry), falla nivel 4 (add_carry_1), acierta nivel 1
  const session = createDiagnosticSession();
  session.submitAnswer(session.getCurrentItem().prob.answer); // 2
  session.submitAnswer(session.getCurrentItem().prob.answer); // 3
  session.submitAnswer(999); // falla 4 → baja a 1
  session.submitAnswer(session.getCurrentItem().prob.answer); // 1

  const res = applyDiagnosticResults(eng, session.getAnswers());
  assert.equal(res.recommendedSkillId, 'add_carry_1');
  assert.deepEqual(res.placedSkills.slice().sort(), ['add_basic', 'add_no_carry', 'count_10', 'make_10', 'pv_tens']);

  // Cada ancestro queda `placed` (Ubicada) con 0% dominio, 0 intentos y 0 estrellas
  for (const id of res.placedSkills) {
    const st = eng.getSkillState(id);
    assert.equal(st.placed, true);
    assert.equal(st.mastery, 0);
    assert.equal(st.attempts, 0);
    assert.equal(st.endlessTier, 0);
    assert.equal(eng.getStatus(id), 'placed');
  }

  // La habilidad ubicada (add_carry_1) queda desbloqueada y recomendada
  assert.equal(eng.isUnlocked('add_carry_1'), true);
  assert.equal(eng.getStatus('add_carry_1'), 'available');
  assert.equal(eng.getSkillState('add_carry_1').mastery, 0);
});

test('Ítem 1 (Ubicada): placed con intentos reales y bajo dominio (<0.65) ya NO desbloquea descendientes', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  // Ubicamos en add_carry_1 (marca add_no_carry y ancestros como placed)
  applyDiagnosticResults(eng, [
    { level: 2, skillId: 'add_basic', choice: 12, ok: true },
    { level: 3, skillId: 'add_no_carry', choice: 37, ok: true },
    { level: 4, skillId: 'add_carry_1', choice: 99, ok: false },
  ]);
  assert.equal(eng.isUnlocked('add_carry_1'), true);

  // Ahora el niño practica add_no_carry y falla (attempts > 0, mastery < 0.65)
  eng.recordAttempt('add_no_carry', { ok: false, ms: 5000, hints: 0, mode: 'solo', affectsMastery: true });
  assert.equal(eng.getSkillState('add_no_carry').attempts, 1);
  assert.ok(eng.getSkillState('add_no_carry').mastery < 0.65);

  // Regla estricta: una vez que attempts > 0, placed ya NO desbloquea; rige mastery >= 0.65
  assert.equal(eng.isUnlocked('add_carry_1'), false);
  assert.notEqual(eng.getStatus('add_no_carry'), 'placed');
});

test('Ítem 1 (Ubicada): migración de un estado guardado sin campo placed carga placed: false sin pérdida', () => {
  const storage = createMemoryStorage();
  const legacySaved = {
    version: 3,
    totalSolved: 4,
    skills: {
      count_10: {
        mastery: 0.8,
        endlessTier: 0,
        attempts: 4,
        correct: 4,
        streak: 4,
        recent: [],
        phaseDone: { show: true, guided: true, solo: true, challenge: false },
        stuckCount: 0,
        lastPracticed: 12345,
        lastPrompt: '',
        // sin campo `placed`
      },
    },
  };
  storage.setItem(STORAGE_KEY, JSON.stringify(legacySaved));

  const eng = new AdaptiveEngine(storage);
  assert.equal(eng.getSkillState('count_10').placed, false);
  assert.equal(eng.getSkillState('count_10').mastery, 0.8);
  assert.equal(eng.getSkillState('add_carry_1').placed, false);
});

test('Repetir el diagnóstico desde Padres NUNCA sobrescribe ni baja habilidades con intentos reales', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  eng.state.skills.count_10.mastery = 0.95;
  eng.state.skills.count_10.attempts = 8;
  eng.state.skills.add_basic.mastery = 0.88;
  eng.state.skills.add_basic.attempts = 6;
  eng.state.skills.add_carry_1.mastery = 0.55;
  eng.state.skills.add_carry_1.attempts = 4;
  eng.state.totalSolved = 18;
  eng.save();

  assert.equal(hasExistingProgress(eng), true);
  assert.equal(shouldLaunchDiagnosticOnStart(eng), false);

  // Se repite el diagnóstico desde Padres y el niño falla todas o acierta distinto
  const res = applyDiagnosticResults(eng, [
    { level: 2, skillId: 'add_basic', choice: 99, ok: false },
    { level: 1, skillId: 'make_10', choice: 99, ok: false },
    { level: 0, skillId: 'count_10', choice: 99, ok: false },
  ]);

  assert.equal(res.preservedExistingProgress, true);
  assert.deepEqual(res.placedSkills, []);
  assert.equal(eng.state.skills.count_10.mastery, 0.95);
  assert.equal(eng.state.skills.count_10.attempts, 8);
  assert.equal(eng.state.skills.count_10.placed, false);
  assert.equal(eng.state.skills.add_basic.mastery, 0.88);
  assert.equal(eng.state.skills.add_basic.attempts, 6);
  assert.equal(eng.state.skills.add_carry_1.mastery, 0.55);
  assert.equal(eng.state.skills.add_carry_1.attempts, 4);
  assert.equal(eng.state.totalSolved, 18);
});

test('Omitir el diagnóstico marca diagnosticDone sin modificar ninguna habilidad', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  const res = applyDiagnosticResults(eng, [], { skipped: true });
  assert.equal(res.skipped, true);
  assert.equal(eng.state.diagnosticDone, true);
  for (const item of DIAGNOSTIC_ITEMS) {
    assert.equal(eng.state.skills[item.skillId].mastery, 0);
    assert.equal(eng.state.skills[item.skillId].placed, false);
  }
});
