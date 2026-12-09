import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AdaptiveEngine,
  STORAGE_KEY,
  BACKUP_KEY,
  SCHEMA_VERSION,
  LEITNER_INTERVALS_MS,
  NON_MASTERY_MODES,
} from '../tutor/engine.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('Migración de esquema v2 → v3 crea copia de seguridad exacta y conserva progreso', () => {
  const legacyV2 = {
    version: 2,
    adaptiveIn3D: true,
    voiceEnabled: false,
    crystals: 42,
    bestStreak: 9,
    highScores: { place_value: 7, race: 15, array_grid: 4, flashcards: 120, fraction_cut: 6 },
    skills: {
      count_10: {
        mastery: 0.9,
        endlessTier: 2,
        attempts: 12,
        correct: 11,
        streak: 4,
        recent: [{ ok: true, ms: 2500, hints: 0, ts: 1000 }],
        phaseDone: { show: true, guided: true, solo: true, challenge: false },
        stuckCount: 0,
        lastPracticed: 1000,
        lastPrompt: 'Cuenta 7',
      },
      add_carry_1: {
        mastery: 0.45,
        attempts: 5,
        correct: 3,
      },
    },
  };
  const rawLegacy = JSON.stringify(legacyV2);
  const storage = createMemoryStorage({ [STORAGE_KEY]: rawLegacy });

  const eng = new AdaptiveEngine(storage);

  // 1) Respaldo exacto previo a la migración
  assert.equal(storage.getItem(BACKUP_KEY), rawLegacy);

  // 2) Esquema actualizado a v3 y persistido en STORAGE_KEY
  assert.equal(eng.state.version, SCHEMA_VERSION);
  assert.equal(SCHEMA_VERSION, 3);
  const savedAfter = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(savedAfter.version, 3);

  // 3) Datos previos preservados
  assert.equal(eng.state.crystals, 42);
  assert.equal(eng.state.voiceEnabled, false);
  assert.equal(eng.state.skills.count_10.mastery, 0.9);
  assert.equal(eng.state.skills.count_10.endlessTier, 2);
  assert.equal(eng.state.skills.count_10.phaseDone.solo, true);
  assert.equal(eng.state.skills.add_carry_1.mastery, 0.45);
  assert.equal(eng.state.highScores.race, 15);

  // 4) Nuevos defaults v3 presentes
  assert.equal(eng.state.friendly3D, true);
  assert.equal(eng.state.voiceRate, 1.0);
  assert.equal(eng.state.readChoices, false);
  assert.equal(eng.state.dyslexiaFont, false);
  assert.equal(eng.state.diagnosticDone, false);
  assert.equal(eng.state.highScores.projectile, 0);

  // 5) Recargar ya en v3 no sobrescribe el backup original
  eng.state.crystals = 99;
  eng.save();
  const eng2 = new AdaptiveEngine(storage);
  assert.equal(eng2.state.crystals, 99);
  assert.equal(storage.getItem(BACKUP_KEY), rawLegacy);

  // 6) Incluso si ocurre una migración posterior, un backup existente jamás se sobrescribe
  const laterV2 = JSON.stringify({ version: 2, crystals: 123 });
  storage.setItem(STORAGE_KEY, laterV2);
  const eng3 = new AdaptiveEngine(storage);
  assert.equal(eng3.state.crystals, 123);
  assert.equal(storage.getItem(BACKUP_KEY), rawLegacy);
});

test('affectsMastery: false y modos no evaluados (arcade, playground, play, predict, name) nunca alteran dominio ni disparan retroceso', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  // Preparar estado inicial conocido en add_carry_1
  eng.state.skills.add_carry_1.mastery = 0.5;
  eng.state.skills.add_carry_1.attempts = 4;
  eng.state.skills.add_carry_1.correct = 3;
  eng.state.skills.add_carry_1.streak = 2;
  eng.state.skills.add_carry_1.stuckCount = 0;

  // Probar 3 fallos seguidos con affectsMastery: false en modo solo
  for (let i = 0; i < 3; i++) {
    const res = eng.recordAttempt('add_carry_1', { ok: false, ms: 3000, mode: 'solo', affectsMastery: false });
    assert.equal(res.affectsMastery, false);
    assert.equal(res.action, 'stay');
    assert.equal(res.delta, 0);
  }

  // Probar cada modo protegido por NON_MASTERY_MODES (acierto y fallo)
  for (const mode of NON_MASTERY_MODES) {
    const crystalsBefore = eng.state.crystals;
    const resFail = eng.recordAttempt('add_carry_1', { ok: false, ms: 2000, mode });
    const resOk = eng.recordAttempt('add_carry_1', { ok: true, ms: 1500, mode });

    assert.equal(resFail.affectsMastery, false);
    assert.equal(resFail.action, 'stay');
    assert.equal(resOk.affectsMastery, false);
    assert.equal(resOk.delta, 0);

    if (mode !== 'arcade') {
      assert.equal(eng.state.crystals, crystalsBefore, `El modo ${mode} no debe cambiar cristales`);
    }
  }

  // Verificar que el dominio y estadísticas de la habilidad siguen intactos
  const st = eng.state.skills.add_carry_1;
  assert.equal(st.mastery, 0.5);
  assert.equal(st.attempts, 4);
  assert.equal(st.correct, 3);
  assert.equal(st.streak, 2);
  assert.equal(st.stuckCount, 0);
  assert.equal(st.recent.length, 0);
});

test('Retroceso automático al prerrequisito más débil tras 2 fallos y review_show en habilidad raíz', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  // add_carry_2 tiene prereqs: ['add_carry_1', 'pv_hundreds']
  eng.state.skills.add_carry_1.mastery = 0.85;
  eng.state.skills.pv_hundreds.mastery = 0.65;
  eng.state.skills.add_carry_2.mastery = 0.4;

  const r1 = eng.recordAttempt('add_carry_2', { ok: false, ms: 4000, mode: 'solo' });
  assert.equal(r1.action, 'stay');
  assert.equal(r1.mastery, 0.3);

  const r2 = eng.recordAttempt('add_carry_2', { ok: false, ms: 4000, mode: 'solo' });
  assert.equal(r2.action, 'step_back');
  assert.equal(r2.recommendation, 'pv_hundreds');
  assert.equal(r2.mastery, 0.2);

  // Habilidad raíz (count_10 no tiene prereqs) -> review_show sobre sí misma
  eng.state.skills.count_10.mastery = 0.3;
  eng.recordAttempt('count_10', { ok: false, ms: 4000, mode: 'solo' });
  const rootFail2 = eng.recordAttempt('count_10', { ok: false, ms: 4000, mode: 'solo' });
  assert.equal(rootFail2.action, 'review_show');
  assert.equal(rootFail2.recommendation, 'count_10');
});

test('Cajas de Leitner: avanza 1→5 al acertar, regresa a Caja 1 al fallar y no cambia en Relámpago Arcade', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);
  const card = eng.state.leitner[0];
  assert.equal(card.box, 1);

  // Subir progresivamente hasta Caja 5
  for (let expectedBox = 2; expectedBox <= 5; expectedBox++) {
    const before = Date.now();
    const res = eng.reviewFlashcard(card.id, true, 2200);
    assert.equal(res.affectsMastery, true);
    assert.equal(res.newBox, expectedBox);
    assert.equal(card.box, expectedBox);
    assert.ok(card.nextDue >= before + LEITNER_INTERVALS_MS[expectedBox - 1] - 50);
  }

  // Acertar en Caja 5 mantiene tope en Caja 5
  const capRes = eng.reviewFlashcard(card.id, true, 2000);
  assert.equal(capRes.newBox, 5);

  // Relámpago 60s Arcade (affectsMastery: false): no mueve caja ni dominio al fallar o acertar
  const masteryBeforeBlitz = eng.state.skills[card.skillId].mastery;
  const nextDueBeforeBlitz = card.nextDue;
  const seenBeforeBlitz = card.seen;

  const blitzFail = eng.reviewFlashcard(card.id, false, 1800, { affectsMastery: false });
  assert.equal(blitzFail.affectsMastery, false);
  assert.equal(card.box, 5);
  assert.equal(card.nextDue, nextDueBeforeBlitz);
  assert.equal(card.seen, seenBeforeBlitz);
  assert.equal(eng.state.skills[card.skillId].mastery, masteryBeforeBlitz);

  // Fallo en repaso Leitner normal: regresa a Caja 1 y reduce dominio
  const failRes = eng.reviewFlashcard(card.id, false, 4000, { affectsMastery: true });
  assert.equal(failRes.prevBox, 5);
  assert.equal(failRes.newBox, 1);
  assert.equal(card.box, 1);
  assert.ok(eng.state.skills[card.skillId].mastery < masteryBeforeBlitz);
});

test('Desbloqueo de habilidades por prerrequisitos (>= 0.65) y subida rápida (level_up)', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  // count_10 está desbloqueada desde el inicio; make_10 depende de count_10
  assert.equal(eng.isUnlocked('count_10'), true);
  assert.equal(eng.isUnlocked('make_10'), false);

  // 3 aciertos rápidos sin pistas en count_10 suben dominio y disparan level_up
  eng.recordAttempt('count_10', { ok: true, ms: 2000, hints: 0, mode: 'solo' });
  eng.recordAttempt('count_10', { ok: true, ms: 2000, hints: 0, mode: 'solo' });
  const r3 = eng.recordAttempt('count_10', { ok: true, ms: 2000, hints: 0, mode: 'solo' });

  assert.equal(r3.action, 'level_up');
  assert.ok(eng.state.skills.count_10.mastery >= 0.65);
  assert.equal(eng.isUnlocked('make_10'), true);
});

test('Modo Explorador Amigable (friendly3D) viene activo por defecto, se guarda y respeta migración', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);
  assert.equal(eng.isFriendly3D(), true);
  assert.equal(eng.state.friendly3D, true);

  // Cambiar a Persecución Clásica y recargar: debe persistir en false
  eng.setFriendly3D(false);
  assert.equal(eng.isFriendly3D(), false);
  const reloaded = new AdaptiveEngine(storage);
  assert.equal(reloaded.isFriendly3D(), false);
  assert.equal(reloaded.state.friendly3D, false);

  // Volver a activar Explorador Amigable
  reloaded.setFriendly3D(true);
  const reloaded2 = new AdaptiveEngine(storage);
  assert.equal(reloaded2.isFriendly3D(), true);
});

