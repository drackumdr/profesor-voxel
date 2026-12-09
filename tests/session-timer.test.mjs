import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluateSessionTimer } from '../tutor/session-timer.js';
import { PhaseLogger } from '../tutor/phase-log.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('Temporizador de sesión: nunca interrumpe una fase o ronda activa y muestra aviso suave', () => {
  // En práctica activa (ej. niño resolviendo Automatizar en papel) con meta vencida:
  const activeRes = evaluateSessionTimer({
    tab: 'practice',
    elapsedSec: 360,
    targetSec: 300,
    sessionSolved: 4,
    hasActivePhase: true,
  });
  assert.equal(activeRes.goalReached, true);
  assert.equal(activeRes.shouldCloseNow, false, 'NO debe cerrar de golpe durante una fase activa');
  assert.equal(activeRes.deferUntilRoundEnd, true, 'debe diferir el cierre hasta terminar la ronda');
  assert.match(activeRes.clockText, /termina esta ronda/i);

  // En Flashcards activas tampoco interrumpe
  const fcRes = evaluateSessionTimer({
    tab: 'flashcards',
    elapsedSec: 310,
    targetSec: 300,
    sessionSolved: 5,
    hasActivePhase: false,
  });
  assert.equal(fcRes.shouldCloseNow, false);
  assert.equal(fcRes.deferUntilRoundEnd, true);

  // En el mapa de Lecciones sin fase activa sí puede cerrar
  const idleRes = evaluateSessionTimer({
    tab: 'lessons',
    elapsedSec: 310,
    targetSec: 300,
    sessionSolved: 4,
    hasActivePhase: false,
  });
  assert.equal(idleRes.shouldCloseNow, true);
  assert.equal(idleRes.deferUntilRoundEnd, false);

  // En Playground/Arcade/Padres el temporizador queda pausado
  const pgRes = evaluateSessionTimer({
    tab: 'playground',
    elapsedSec: 600,
    targetSec: 300,
    sessionSolved: 10,
    hasActivePhase: false,
  });
  assert.equal(pgRes.shouldCloseNow, false);
  assert.equal(pgRes.goalReached, false);
});

test('Temporizador diferido: al completar la fase y cerrar sesión, NO la marca como abandoned', () => {
  const storage = createMemoryStorage();
  let fakeNow = 10000;
  const logger = new PhaseLogger(storage, { now: () => fakeNow, silentConsole: true });

  logger.startPhase('add_carry_1', 'automate');
  fakeNow += 320000; // Niño resolvió con calma en papel (~5 min)

  // Vence el temporizador mientras la fase sigue activa → se difiere, NO se abandona
  const tick = evaluateSessionTimer({
    tab: 'practice',
    elapsedSec: 605,
    targetSec: 300,
    sessionSolved: 5,
    hasActivePhase: Boolean(logger.getActive()),
  });
  assert.equal(tick.deferUntilRoundEnd, true);
  assert.ok(logger.getActive(), 'la fase debe seguir abierta mientras el niño termina');

  // El niño termina la última tarjeta → markCompleted() ANTES del cierre de sesión
  const entry = logger.markCompleted();
  assert.equal(entry.completed, true);
  assert.equal(entry.abandoned, false);
  assert.equal(logger.getActive(), null);

  // Limpieza al cambiar a session_done ya no encuentra fase activa ni marca abandono
  if (logger.getActive()) {
    logger.markAbandoned();
  }
  const saved = logger.getEntries();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].completed, true);
  assert.equal(saved[0].abandoned, false);
});
