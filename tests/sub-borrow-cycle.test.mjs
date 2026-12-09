import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AdaptiveEngine } from '../tutor/engine.js';
import { FusionModel } from '../tutor/engines/fusion-engine.js';
import { PhaseLogger } from '../tutor/phase-log.js';
import { SUB_BORROW_PHRASES } from '../tutor/phrases.js';
import {
  getFivePhaseConfig,
  hasFivePhaseCycle,
  SUB_BORROW_1_CONFIG,
  SUB_BORROW_AUTOMATE_SEEDS,
} from '../tutor/cycle-configs.js';
import {
  FIVE_PHASE_ORDER,
  NON_MASTERY_PHASES,
  recordPhaseOutcome,
  evaluateOperateFailure,
  buildAutomateDeck,
  recordAutomateCardResult,
  countCarriesOrBorrows,
  scoreAutomateCardDifficulty,
  formatSpokenWithChoices,
} from '../tutor/cycle-template.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
  };
}

test('sub_borrow_1 es una configuración de la plantilla (sin copiar cycle-add-carry.js) usando explosión 1D→10U', () => {
  assert.equal(existsSync(resolve('tutor/cycle-sub-borrow.js')), false, 'NO debe existir copia dedicada cycle-sub-borrow.js');
  assert.equal(hasFivePhaseCycle('sub_borrow_1'), true);
  assert.deepEqual(FIVE_PHASE_ORDER, ['play', 'predict', 'name', 'operate', 'automate']);

  const cfg = getFivePhaseConfig('sub_borrow_1');
  assert.equal(cfg, SUB_BORROW_1_CONFIG);
  assert.equal(cfg.engine, 'fusion');
  assert.equal(cfg.triggerAction, 'explode');
  assert.equal(cfg.operate.fallbackPrereq, 'sub_no_borrow');
  assert.equal(cfg.phrases.play.intro, SUB_BORROW_PHRASES.play.intro);
  assert.equal(cfg.phrases.paperIntro.body, SUB_BORROW_PHRASES.paperIntro.body);

  // cycle.js despacha por configuración de plantilla
  const cycleSrc = readFileSync(resolve('tutor/cycle.js'), 'utf8');
  assert.match(cycleSrc, /getFivePhaseConfig\(skillId\)/);
  assert.match(cycleSrc, /mountFivePhaseCycle\(container,\s*fivePhaseConfig,\s*callbacks\)/);
});

test('sub_borrow_1 usa explosión 1D→10U de FusionModel en Jugar, Predecir y Nombrar', () => {
  // Jugar: 3D + 2U → explota a 2D + 12U (valor total conservado = 32)
  const mPlay = new FusionModel({ mode: 'lesson', showSymbols: false, initialState: SUB_BORROW_1_CONFIG.play.initialState });
  assert.equal(mPlay.total, 32);
  assert.equal(mPlay.canExplode('t'), true);
  assert.equal(mPlay.explode('t').ok, true);
  assert.deepEqual(mPlay.counts, { m: 0, h: 0, t: 2, o: 12 });
  assert.equal(mPlay.getState().t, 2);
  assert.equal(mPlay.getState().o, 12);
  assert.equal(mPlay.total, 32);

  // Predecir R1 (2D + 3U → 1D + 13U) y R2 (4D + 1U → 3D + 11U)
  const mR1 = new FusionModel({ mode: 'lesson', showSymbols: false, initialState: SUB_BORROW_1_CONFIG.predict.rounds[0].initialState });
  assert.equal(mR1.explode('t').ok, true);
  assert.deepEqual(mR1.counts, { m: 0, h: 0, t: 1, o: 13 });

  const mR2 = new FusionModel({ mode: 'lesson', showSymbols: false, initialState: SUB_BORROW_1_CONFIG.predict.rounds[1].initialState });
  assert.equal(mR2.explode('t').ok, true);
  assert.deepEqual(mR2.counts, { m: 0, h: 0, t: 3, o: 11 });

  // Nombrar: 42 − 17 (4D + 2U → 3D + 12U)
  const mName = new FusionModel({ mode: 'lesson', showSymbols: true, initialState: SUB_BORROW_1_CONFIG.name.initialState });
  assert.equal(mName.total, 42);
  assert.equal(mName.explode('t').ok, true);
  assert.deepEqual(mName.counts, { m: 0, h: 0, t: 3, o: 12 });
  assert.equal(SUB_BORROW_1_CONFIG.name.demoProb.answer, 25);
});

test('sub_borrow_1 cumple las mismas reglas: Jugar/Predecir/Nombrar sin dominio, saltos sin fallo, 2 fallos en Operar ofrecen alternativa', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);
  let fakeNow = 2000;
  const logger = new PhaseLogger(storage, { now: () => fakeNow, silentConsole: true });

  // 1) Fases no evaluadas no mueven dominio ni intentos
  for (const ph of NON_MASTERY_PHASES) {
    const res = recordPhaseOutcome({ engineInstance: eng, logger, skillId: 'sub_borrow_1', phase: ph, ok: false });
    assert.equal(res.affectsMastery, false);
  }
  assert.equal(eng.state.skills.sub_borrow_1.mastery, 0);
  assert.equal(eng.state.skills.sub_borrow_1.attempts, 0);

  // 2) Saltar Jugar o Predecir nunca cuenta como fallo
  logger.startPhase('sub_borrow_1', 'play');
  fakeNow += 3000;
  const skipPlay = recordPhaseOutcome({ engineInstance: eng, logger, skillId: 'sub_borrow_1', phase: 'play', skipped: true });
  assert.equal(skipPlay.skipped, true);
  assert.equal(skipPlay.logEntry.fails, 0);

  logger.startPhase('sub_borrow_1', 'predict');
  fakeNow += 4000;
  const skipPred = recordPhaseOutcome({ engineInstance: eng, logger, skillId: 'sub_borrow_1', phase: 'predict', skipped: true });
  assert.equal(skipPred.skipped, true);
  assert.equal(skipPred.logEntry.fails, 0);

  // 3) Dos fallos en Operar ofrecen bloques, prerrequisito sub_no_borrow y pista
  const after1 = evaluateOperateFailure({
    consecutiveFails: 1,
    skillId: 'sub_borrow_1',
    fallbackPrereq: SUB_BORROW_1_CONFIG.operate.fallbackPrereq,
    offerMessage: SUB_BORROW_PHRASES.operate.twoFailsOffer,
  });
  assert.equal(after1.showAlternative, false);

  const after2 = evaluateOperateFailure({
    consecutiveFails: 2,
    skillId: 'sub_borrow_1',
    fallbackPrereq: SUB_BORROW_1_CONFIG.operate.fallbackPrereq,
    offerMessage: SUB_BORROW_PHRASES.operate.twoFailsOffer,
  });
  assert.equal(after2.showAlternative, true);
  assert.equal(after2.prereqId, 'sub_no_borrow');
  assert.deepEqual(after2.options.map(o => o.id), ['blocks', 'prereq', 'hint_retry']);
  assert.match(after2.message, /resta sin préstamo/i);
});

test('sub_borrow_1 Automatizar: orden fácil→difícil sin doble préstamo, 1ª ronda sin peso de velocidad y lectura de opciones', () => {
  const eng = new AdaptiveEngine(createMemoryStorage());
  const now = Date.now();

  // Semillas verificadas matemáticamente y ordenadas ascendentemente
  for (const s of SUB_BORROW_AUTOMATE_SEEDS) {
    const [a, b] = s.q.split('−').map(n => parseInt(n.trim(), 10));
    assert.equal(a - b, s.a, `semilla ${s.q} debe dar ${s.a}`);
    assert.equal(countCarriesOrBorrows(a, b, '−'), 1, `semilla ${s.q} debe tener exactamente 1 préstamo`);
  }

  const deck = buildAutomateDeck(eng, 'sub_borrow_1', 5, now, SUB_BORROW_AUTOMATE_SEEDS);
  assert.equal(deck.length, 5);
  assert.ok(deck.every(c => c.skillId === 'sub_borrow_1'));
  for (let i = 1; i < deck.length; i++) {
    assert.ok(scoreAutomateCardDifficulty(deck[i - 1]) <= scoreAutomateCardDifficulty(deck[i]));
  }

  // Primera ronda ignora velocidad (65s con papel === mismo dominio que rápido)
  const slowRes = recordAutomateCardResult({ engineInstance: eng, card: deck[0], ok: true, ms: 65000 });
  assert.equal(slowRes.ignoreSpeed, true);
  assert.equal(slowRes.newBox, 2);
  assert.equal(slowRes.review.evalRes.fast, false);

  // readChoices en Predecir R2 y Nombrar Q2
  const r2 = SUB_BORROW_1_CONFIG.predict.rounds[1];
  const r2Spoken = formatSpokenWithChoices(r2.prompt, r2.options, true);
  assert.match(r2Spoken, /Opción 1: 2 barras azules/);
  assert.match(r2Spoken, /Opción 2: 3 barras azules/);

  const q2Spoken = formatSpokenWithChoices(SUB_BORROW_PHRASES.name.q2Prompt, SUB_BORROW_1_CONFIG.name.q2Options, true);
  assert.match(q2Spoken, /Opción 1: Se queda con 1 Decena menos/);
});
