import test from 'node:test';
import assert from 'node:assert/strict';

import { PhaseLogger, PHASE_LOG_KEY } from '../tutor/phase-log.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
  };
}

test('PhaseLogger registra por fase duración, fallos, pistas, saltos (sin fallo) y abandonos solo en local', () => {
  const storage = createMemoryStorage();
  let fakeNow = 10000;
  const logger = new PhaseLogger(storage, { now: () => fakeNow, silentConsole: true });

  // 1) Fase Jugar saltada: registra salto, NUNCA cuenta como fallo
  logger.startPhase('add_carry_1', 'play');
  fakeNow += 4500;
  const ePlay = logger.markSkipped();
  assert.equal(ePlay.phase, 'play');
  assert.equal(ePlay.skipped, true);
  assert.equal(ePlay.fails, 0);
  assert.equal(ePlay.abandoned, false);
  assert.equal(ePlay.durationMs, 4500);

  // 2) Fase Operar con 2 fallos y 1 pista, completada
  logger.startPhase('add_carry_1', 'operate');
  fakeNow += 3000;
  logger.recordFail();
  logger.recordHint();
  fakeNow += 5000;
  logger.recordFail();
  fakeNow += 2000;
  const eOp = logger.markCompleted();
  assert.equal(eOp.completed, true);
  assert.equal(eOp.fails, 2);
  assert.equal(eOp.hints, 1);
  assert.equal(eOp.durationMs, 10000);

  // 3) Fase Automatizar abandonada al salir
  logger.startPhase('add_carry_1', 'automate');
  fakeNow += 2500;
  const eAb = logger.markAbandoned();
  assert.equal(eAb.abandoned, true);
  assert.equal(eAb.completed, false);
  assert.equal(eAb.durationMs, 2500);

  // Persistencia en localStorage y resumen legible + JSON
  assert.ok(storage.getItem(PHASE_LOG_KEY));
  const reloaded = new PhaseLogger(storage, { now: () => fakeNow, silentConsole: true });
  assert.equal(reloaded.getEntries().length, 3);

  const summary = reloaded.getSummary();
  assert.equal(summary.localOnly, true);
  assert.equal(summary.totalEntries, 3);
  const txt = reloaded.formatExportText();
  assert.match(txt, /add_carry_1 \/ play: visitas=1, completadas=0, saltos=1, abandonos=0, cierreTimer=0, fallos=0/);
  assert.match(txt, /add_carry_1 \/ operate: visitas=1, completadas=1, saltos=0, abandonos=0, cierreTimer=0, fallos=2, pistas=1/);
  assert.match(txt, /add_carry_1 \/ automate: visitas=1, completadas=0, saltos=0, abandonos=1, cierreTimer=0/);

  // Borrado limpia almacenamiento local por completo
  reloaded.clear();
  assert.equal(reloaded.getEntries().length, 0);
  assert.equal(storage.getItem(PHASE_LOG_KEY), null);
});

test('Ítem 4 (registro de Padres): PhaseLogger incluye nombre e idioma de la voz seleccionada en resumen y texto copiable', () => {
  const storage = createMemoryStorage();
  const logger = new PhaseLogger(storage, {
    now: () => 20000,
    silentConsole: true,
    getVoiceInfo: () => ({ name: 'Paulina', lang: 'es-MX', voiceCount: 4, supported: true }),
  });

  const summary = logger.getSummary();
  assert.deepEqual(summary.voice, { name: 'Paulina', lang: 'es-MX' });

  const exportTxt = logger.formatExportText();
  assert.match(exportTxt, /Voz seleccionada: Paulina \(es-MX\)/);
  assert.match(exportTxt, /"name": "Paulina"/);
  assert.match(exportTxt, /"lang": "es-MX"/);
});

test('Registro de fases distingue cierre por temporizador (closedByTimer) de un abandono real', () => {
  const storage = createMemoryStorage();
  let fakeNow = 50000;
  const logger = new PhaseLogger(storage, { now: () => fakeNow, silentConsole: true });

  logger.startPhase('add_carry_1', 'automate');
  fakeNow += 120000;
  const entry = logger.markClosedByTimer();
  assert.equal(entry.closedByTimer, true);
  assert.equal(entry.abandoned, false, 'un cierre por temporizador NO debe contarse como abandono real');
  assert.equal(entry.completed, false);

  const summary = logger.getSummary();
  assert.equal(summary.sessionClosedByTimer, true);
  assert.equal(summary.byPhase[0].closedByTimer, 1);
  assert.equal(summary.byPhase[0].abandoned, 0);
  assert.equal(summary.entries[0].closedByTimer, true);
  assert.equal(summary.entries[0].abandoned, false);

  const exportTxt = logger.formatExportText();
  assert.match(exportTxt, /Sesión cerrada por temporizador: Sí/);
  assert.match(exportTxt, /abandonos=0, cierreTimer=1/);
});


