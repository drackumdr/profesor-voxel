import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AdaptiveEngine,
  STORAGE_KEY,
  BACKUP_KEY,
  LEGACY_HIGHSCORE_KEYS,
  SCHEMA_VERSION,
} from '../tutor/engine.js';
import { PLAYGROUND_TABLES } from '../tutor/playground.js';
import { ARCADE_META } from '../tutor/minigames.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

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
  };
}

test('Playground y Arcade NUNCA modifican engine.state.skills ni engine.state.leitner', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  // Sembrar progreso conocido en skills y leitner
  eng.state.skills.add_carry_1.mastery = 0.62;
  eng.state.skills.add_carry_1.attempts = 7;
  eng.state.skills.add_carry_1.correct = 5;
  eng.state.skills.add_carry_1.streak = 2;
  eng.state.skills.add_carry_1.stuckCount = 1;
  eng.state.skills.add_carry_1.endlessTier = 1;
  eng.state.skills.pv_tens.mastery = 0.4;
  eng.state.leitner[0].box = 3;
  eng.state.leitner[0].seen = 6;
  eng.state.leitner[0].ok = 5;
  eng.state.leitner[0].nextDue = 123456789;
  eng.save();

  const skillsSnapshot = JSON.stringify(eng.state.skills);
  const leitnerSnapshot = JSON.stringify(eng.state.leitner);
  const crystalsBeforePlayground = eng.state.crystals;

  // Simular actividad en Playground (incluso si alguien intentara invocar recordAttempt con mode: 'playground')
  for (const ok of [true, false, false, true]) {
    const res = eng.recordAttempt('add_carry_1', { ok, ms: 2000, mode: 'playground' });
    assert.equal(res.affectsMastery, false);
    assert.equal(res.delta, 0);
  }
  assert.equal(eng.state.crystals, crystalsBeforePlayground, 'Playground jamás debe sumar cristales');

  // Simular actividad intensa en Arcade (Maratón, manipulativos infinitos y Relámpago 60s) + récords
  for (const sid of ['add_carry_1', 'pv_tens', 'mul_groups', 'frac_unit']) {
    eng.recordAttempt(sid, { ok: true, ms: 1800, mode: 'arcade', affectsMastery: false });
    eng.recordAttempt(sid, { ok: false, ms: 4200, mode: 'arcade', affectsMastery: false });
    eng.recordAttempt(sid, { ok: false, ms: 4200, mode: 'arcade', affectsMastery: false });
  }
  eng.reviewFlashcard(eng.state.leitner[0].id, false, 1500, { affectsMastery: false });
  eng.reviewFlashcard(eng.state.leitner[0].id, true, 1200, { affectsMastery: false });
  eng.updateHighScore('race', 22);
  eng.updateHighScore('flashcards', 180);
  eng.updateHighScore('place_value', 14);
  eng.updateHighScore('array_grid', 11);
  eng.updateHighScore('fraction_cut', 9);

  // Confirmar que skills y leitner son byte-a-byte idénticos
  assert.equal(JSON.stringify(eng.state.skills), skillsSnapshot, 'skills debe quedar intacto tras Playground y Arcade');
  assert.equal(JSON.stringify(eng.state.leitner), leitnerSnapshot, 'leitner debe quedar intacto tras Playground y Arcade');

  // Confirmar que los récords de Arcade sí se guardaron localmente
  assert.equal(eng.getHighScore('race'), 22);
  assert.equal(eng.getHighScore('flashcards'), 180);
  assert.equal(eng.getHighScore('place_value'), 14);
  assert.equal(eng.getHighScore('array_grid'), 11);
  assert.equal(eng.getHighScore('fraction_cut'), 9);
});

test('Contrato estático de Playground: sin recordAttempt/reviewFlashcard y con 3 mesas libres', () => {
  const pgSource = fs.readFileSync(path.join(ROOT, 'tutor', 'playground.js'), 'utf8');
  assert.equal(/recordAttempt\s*\(/.test(pgSource), false, 'playground.js nunca debe llamar a recordAttempt()');
  assert.equal(/reviewFlashcard\s*\(/.test(pgSource), false, 'playground.js nunca debe llamar a reviewFlashcard()');
  assert.equal(/freePlay\s*:\s*true/.test(pgSource), true, 'playground.js debe montar manipulativos con freePlay: true');

  const tableIds = PLAYGROUND_TABLES.map(t => t.id);
  assert.deepEqual(tableIds, ['place_value', 'array_grid', 'fraction_cut']);

  const arcadeIds = ARCADE_META.map(g => g.id);
  assert.ok(arcadeIds.includes('race'), 'Arcade debe incluir Maratón Infinito (race)');
  assert.ok(arcadeIds.includes('flashcards'), 'Arcade debe incluir Relámpago 60s (flashcards)');
  assert.ok(arcadeIds.includes('place_value'), 'Arcade debe incluir Cajas Infinitas');
  assert.ok(arcadeIds.includes('array_grid'), 'Arcade debe incluir Cuadrícula Infinita');
  assert.ok(arcadeIds.includes('fraction_cut'), 'Arcade debe incluir Fracciones Infinitas');
});

test('Migración de récords (highScores) conserva todos los puntajes previos sin pérdida', () => {
  const legacyState = {
    version: 2,
    highScores: {
      place_value: 19,
      race: '34',
      array_grid: 12,
      flashcards: 260,
      fraction_cut: 8,
      custom_legacy_mode: 77,
    },
  };
  const legacyExtraBag = {
    race: 40,       // mayor que el de state -> debe conservar el máximo (40)
    place_value: 5, // menor que el de state -> debe conservar el mayor (19)
    projectile: 15,
  };

  const storage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify(legacyState),
    [LEGACY_HIGHSCORE_KEYS[0]]: JSON.stringify(legacyExtraBag),
  });

  const eng = new AdaptiveEngine(storage);

  assert.equal(eng.state.version, SCHEMA_VERSION);
  assert.equal(storage.getItem(BACKUP_KEY), JSON.stringify(legacyState));
  assert.equal(eng.getHighScore('place_value'), 19);
  assert.equal(eng.getHighScore('race'), 40);
  assert.equal(eng.getHighScore('array_grid'), 12);
  assert.equal(eng.getHighScore('flashcards'), 260);
  assert.equal(eng.getHighScore('fraction_cut'), 8);
  assert.equal(eng.getHighScore('projectile'), 15);
  assert.equal(eng.getHighScore('custom_legacy_mode'), 77);

  // Actualizar con puntaje menor o inválido jamás borra un récord existente
  assert.equal(eng.updateHighScore('race', 10), false);
  assert.equal(eng.updateHighScore('race', -5), false);
  assert.equal(eng.updateHighScore('race', Number.NaN), false);
  assert.equal(eng.getHighScore('race'), 40);

  // Actualizar con puntaje mayor persiste y sobrevive recarga
  assert.equal(eng.updateHighScore('race', 55), true);
  const reloaded = new AdaptiveEngine(storage);
  assert.equal(reloaded.getHighScore('race'), 55);
  assert.equal(reloaded.getHighScore('flashcards'), 260);
});

test('Compuerta de Padres genera multiplicaciones variadas para adultos y bloquea tras 3 intentos fallidos', async () => {
  const {
    PARENT_GATE_POOL,
    PARENT_GATE_MAX_ATTEMPTS,
    PARENT_GATE_LOCK_MS,
    createParentGateChallenge,
    verifyParentGateAnswer,
    createParentGateController,
    formatLockCountdown,
  } = await import('../tutor/parent-gate.js');

  // Gran variedad dinámica (no un conjunto pequeño y fijo)
  assert.ok(PARENT_GATE_POOL.length >= 100, 'Debe ofrecer al menos 100 operaciones distintas');
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const ch = createParentGateChallenge();
    assert.ok(ch.a >= 12 && ch.a <= 29 && ch.a !== 20);
    assert.ok(ch.b >= 3 && ch.b <= 9);
    assert.equal(ch.answer, ch.a * ch.b);
    seen.add(ch.prompt);
  }
  assert.ok(seen.size >= 15, 'Las operaciones generadas deben variar ampliamente');

  const ch = createParentGateChallenge(() => 0.25);
  assert.equal(verifyParentGateAnswer(ch, String(ch.answer)), true);
  assert.equal(verifyParentGateAnswer(ch, ` ${ch.answer} `), true);
  assert.equal(verifyParentGateAnswer(ch, String(ch.answer + 1)), false);
  assert.equal(verifyParentGateAnswer(ch, ''), false);
  assert.equal(verifyParentGateAnswer(ch, 'abc'), false);
  assert.equal(verifyParentGateAnswer(ch, '-10'), false);

  // Bloqueo temporal tras 3 intentos fallidos y persistencia en storage
  let fakeNow = 1_000_000;
  const gateStorage = createMemoryStorage();
  const ctrl = createParentGateController({
    storage: gateStorage,
    now: () => fakeNow,
    maxAttempts: PARENT_GATE_MAX_ATTEMPTS,
    lockMs: PARENT_GATE_LOCK_MS,
  });

  const f1 = ctrl.recordAttempt(ch, '1');
  assert.equal(f1.ok, false);
  assert.equal(f1.locked, false);
  assert.equal(f1.attemptsLeft, 2);

  const f2 = ctrl.recordAttempt(ch, '2');
  assert.equal(f2.ok, false);
  assert.equal(f2.locked, false);
  assert.equal(f2.attemptsLeft, 1);

  const f3 = ctrl.recordAttempt(ch, '3');
  assert.equal(f3.ok, false);
  assert.equal(f3.locked, true);
  assert.equal(f3.remainingMs, PARENT_GATE_LOCK_MS);
  assert.equal(formatLockCountdown(f3.remainingMs), '3:00');

  // Incluso si se recarga el controlador y se envía la respuesta correcta, sigue bloqueado
  const ctrlReloaded = createParentGateController({ storage: gateStorage, now: () => fakeNow + 60_000 });
  const whileLocked = ctrlReloaded.recordAttempt(ch, String(ch.answer));
  assert.equal(whileLocked.ok, false);
  assert.equal(whileLocked.locked, true);
  assert.equal(whileLocked.remainingMs, PARENT_GATE_LOCK_MS - 60_000);

  // Al vencer los 3 minutos, se desbloquea y acepta la respuesta correcta
  fakeNow += PARENT_GATE_LOCK_MS + 1000;
  const ctrlAfter = createParentGateController({ storage: gateStorage, now: () => fakeNow });
  assert.equal(ctrlAfter.getLockStatus().locked, false);
  const okAfter = ctrlAfter.recordAttempt(ch, String(ch.answer));
  assert.equal(okAfter.ok, true);
  assert.equal(okAfter.locked, false);
});


