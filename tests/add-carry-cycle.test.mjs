import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AdaptiveEngine } from '../tutor/engine.js';
import { FusionModel } from '../tutor/engines/fusion-engine.js';
import { PhaseLogger } from '../tutor/phase-log.js';
import {
  ADD_CARRY_PHASES,
  ADD_CARRY_PHRASES,
  NON_MASTERY_PHASES,
  shouldShowPaperIntro,
  markPaperIntroSeen,
  resetPaperIntroForTest,
  recordPhaseOutcome,
  evaluateOperateFailure,
  buildAutomateDeck,
  recordAutomateCardResult,
  countCarriesOrBorrows,
  scoreAutomateCardDifficulty,
  PREDICT_ROUND_OPTIONS,
  NAME_Q1_OPTIONS,
  NAME_Q2_OPTIONS,
  formatSpokenWithChoices,
} from '../tutor/cycle-add-carry.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
  };
}

test('fusion-engine en modo lesson permite juntar al menos 19 unidades y fusionar 10→1 por sí mismo', () => {
  const model = new FusionModel({
    mode: 'lesson',
    showHundreds: false,
    showSymbols: false,
    initialState: { h: 0, t: 0, o: 6 },
  });

  // El niño puede agregar hasta 19 fichas (y hasta 24) en modo lesson
  const added = model.addTile('o', 13); // 6 + 13 = 19
  assert.equal(added.ok, true);
  assert.equal(model.getState().o, 19);
  assert.ok(model.getState().limits.o >= 19, 'el límite de unidades en lesson debe ser >= 19');
  assert.equal(model.canFuse('o'), true);

  // Al fusionar 10→1 queda 1 decena y 9 unidades (total idéntico = 19)
  const fused = model.fuse('o');
  assert.equal(fused.ok, true);
  assert.equal(fused.state.t, 1);
  assert.equal(fused.state.o, 9);
  assert.equal(fused.state.total, 19);
});

test('Fases iniciales (Jugar, Predecir, Nombrar) NUNCA modifican el dominio ni tratan saltos como fallos', () => {
  assert.deepEqual(ADD_CARRY_PHASES, ['play', 'predict', 'name', 'operate', 'automate']);
  assert.equal(NON_MASTERY_PHASES.has('play'), true);
  assert.equal(NON_MASTERY_PHASES.has('predict'), true);
  assert.equal(NON_MASTERY_PHASES.has('name'), true);
  assert.equal(NON_MASTERY_PHASES.has('operate'), false);
  assert.equal(NON_MASTERY_PHASES.has('automate'), false);

  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);
  const logger = new PhaseLogger(storage, { silentConsole: true });

  // Partimos con dominio inicial 0.25 en add_carry_1
  eng.state.skills.add_carry_1.mastery = 0.25;
  eng.state.skills.add_carry_1.attempts = 2;
  eng.state.skills.add_carry_1.stuckCount = 0;

  // 1) Saltar Jugar: se registra como salto, fails=0, dominio intacto
  logger.startPhase('add_carry_1', 'play');
  const skipPlay = recordPhaseOutcome({
    engineInstance: eng,
    logger,
    skillId: 'add_carry_1',
    phase: 'play',
    skipped: true,
  });
  assert.equal(skipPlay.affectsMastery, false);
  assert.equal(skipPlay.skipped, true);
  assert.equal(skipPlay.logEntry.skipped, true);
  assert.equal(skipPlay.logEntry.fails, 0);
  assert.equal(eng.state.skills.add_carry_1.mastery, 0.25);
  assert.equal(eng.state.skills.add_carry_1.attempts, 2);

  // 2) Predicción "equivocada" en Predecir: NUNCA baja dominio ni sube stuckCount ni cuenta como fallo
  logger.startPhase('add_carry_1', 'predict');
  const predMiss = recordPhaseOutcome({
    engineInstance: eng,
    logger,
    skillId: 'add_carry_1',
    phase: 'predict',
    ok: false,
  });
  assert.equal(predMiss.affectsMastery, false);
  assert.equal(predMiss.engineResult.affectsMastery, false);
  assert.equal(eng.state.skills.add_carry_1.mastery, 0.25);
  assert.equal(eng.state.skills.add_carry_1.attempts, 2);
  assert.equal(eng.state.skills.add_carry_1.stuckCount, 0);

  // Saltar Predecir: tampoco cuenta como fallo
  const skipPred = recordPhaseOutcome({
    engineInstance: eng,
    logger,
    skillId: 'add_carry_1',
    phase: 'predict',
    skipped: true,
  });
  assert.equal(skipPred.logEntry.skipped, true);
  assert.equal(skipPred.logEntry.fails, 0);

  // 3) Error en Nombrar: tampoco altera dominio ni cuenta como fallo evaluado
  logger.startPhase('add_carry_1', 'name');
  const nameMiss = recordPhaseOutcome({
    engineInstance: eng,
    logger,
    skillId: 'add_carry_1',
    phase: 'name',
    ok: false,
  });
  assert.equal(nameMiss.affectsMastery, false);
  assert.equal(eng.state.skills.add_carry_1.mastery, 0.25);
  assert.equal(eng.state.skills.add_carry_1.attempts, 2);
  assert.equal(eng.state.skills.add_carry_1.stuckCount, 0);
});

test('Operar mueve dominio y la regla de dos fallos ofrece alternativa visual y prerrequisito', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);
  const logger = new PhaseLogger(storage, { silentConsole: true });

  eng.state.skills.add_carry_1.mastery = 0.4;
  logger.startPhase('add_carry_1', 'operate');

  // 1er fallo en Operar: baja dominio, aún NO dispara la alternativa de 2 fallos
  const fail1 = recordPhaseOutcome({
    engineInstance: eng,
    logger,
    skillId: 'add_carry_1',
    phase: 'operate',
    ok: false,
    ms: 6000,
    hints: 0,
  });
  assert.equal(fail1.affectsMastery, true);
  assert.ok(eng.state.skills.add_carry_1.mastery < 0.4);
  const eval1 = evaluateOperateFailure({ consecutiveFails: 1, engineResult: fail1.engineResult, skillId: 'add_carry_1' });
  assert.equal(eval1.showAlternative, false);

  // 2do fallo en Operar: SÍ ofrece alternativa con bloques + prerrequisito add_no_carry + pista
  const fail2 = recordPhaseOutcome({
    engineInstance: eng,
    logger,
    skillId: 'add_carry_1',
    phase: 'operate',
    ok: false,
    ms: 7000,
    hints: 1,
  });
  const eval2 = evaluateOperateFailure({ consecutiveFails: 2, engineResult: fail2.engineResult, skillId: 'add_carry_1' });
  assert.equal(eval2.showAlternative, true);
  assert.equal(eval2.prereqId, 'add_no_carry');
  assert.ok(eval2.options.some(o => o.id === 'blocks'));
  assert.ok(eval2.options.some(o => o.id === 'prereq' && o.skillId === 'add_no_carry'));
  assert.ok(eval2.options.some(o => o.id === 'hint_retry'));

  // El registro de fase acumuló exactamente 2 fallos
  const finished = logger.markCompleted();
  assert.equal(finished.fails, 2);
});

test('#intro de papel y lápiz se muestra una sola vez por sesión antes de Operar', () => {
  resetPaperIntroForTest();
  assert.equal(shouldShowPaperIntro(), true);
  markPaperIntroSeen();
  assert.equal(shouldShowPaperIntro(), false);
  resetPaperIntroForTest();
});

test('Automatizar crea mazo de 5 tarjetas de add_carry_1 y actualiza cajas Leitner + dominio', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);

  const deck = buildAutomateDeck(eng, 'add_carry_1', 5);
  assert.equal(deck.length, 5);
  assert.ok(deck.every(c => c.skillId === 'add_carry_1'));

  const prevMastery = eng.state.skills.add_carry_1.mastery;
  const rev = eng.reviewFlashcard(deck[0].id, true, 2800, { affectsMastery: true });
  assert.equal(rev.affectsMastery, true);
  assert.equal(rev.newBox, 2);
  assert.ok(eng.state.skills.add_carry_1.mastery > prevMastery);
});

test('Contrato de arquitectura Etapa 4 y Plantilla: textos aislados, voz speakText, #intro, delegación a cycle-template y registro en Panel de Padres', () => {
  const cycleAddSrc = readFileSync(resolve('tutor/cycle-add-carry.js'), 'utf8');
  const templateSrc = readFileSync(resolve('tutor/cycle-template.js'), 'utf8');
  const configsSrc = readFileSync(resolve('tutor/cycle-configs.js'), 'utf8');
  const studioSrc = readFileSync(resolve('tutor/studio-ui.js'), 'utf8');

  assert.ok(ADD_CARRY_PHRASES.play.intro.length > 10);
  assert.ok(ADD_CARRY_PHRASES.paperIntro.body.length > 10);
  assert.match(cycleAddSrc, /mountFivePhaseCycle\(container,\s*ADD_CARRY_1_CONFIG,\s*callbacks\)/);
  assert.match(configsSrc, /skillId:\s*'add_carry_1'/);
  assert.match(templateSrc, /createFusionEngine/);
  assert.match(templateSrc, /createVerticalWorkpad/);
  assert.match(templateSrc, /speakText\(/);
  assert.match(templateSrc, /id="intro"/);

  // Panel de Padres incluye Copiar y Borrar registro solo tras la compuerta
  assert.match(studioSrc, /id="mtCopyPhaseLog"/);
  assert.match(studioSrc, /id="mtClearPhaseLog"/);
});

test('Ítem 2 (Automatizar): completa con tarjetas efímeras deduplicadas de makeProblem y solo siembra en Caja 1 al fallar', () => {
  const storage = createMemoryStorage();
  const eng = new AdaptiveEngine(storage);
  const now = Date.now();

  // 1) Primera ronda: siembra las 6 tarjetas base y devuelve 5 de Leitner
  const deck1 = buildAutomateDeck(eng, 'add_carry_1', 5, now);
  assert.equal(deck1.length, 5);
  assert.ok(deck1.every(c => c.ephemeral === false));

  // Marcamos como vistas y en enfriamiento futuro todas las tarjetas Leitner existentes de add_carry_1
  // (incluyendo las que expandLeitnerForSkill pueda agregar al cruzar 0.85 de dominio)
  while (true) {
    const pending = eng.state.leitner.filter(
      x => x.skillId === 'add_carry_1' && ((x.seen || 0) === 0 || (x.nextDue || 0) <= now + 1000)
    );
    if (!pending.length) break;
    for (const c of pending) {
      eng.reviewFlashcard(c.id, true, 2500, { affectsMastery: true });
    }
  }
  // Bajamos dominio artificialmente debajo de 0.85 para probar además que cruzar 0.85 en una efímera no toca leitner
  eng.state.skills.add_carry_1.mastery = 0.78;
  const leitnerBefore = JSON.stringify(eng.state.leitner);
  const leitnerCountBefore = eng.state.leitner.length;

  // 2) Segunda ronda inmediata: ya no hay tarjetas Leitner vencidas → rellena con 5 efímeras deduplicadas
  const deck2 = buildAutomateDeck(eng, 'add_carry_1', 5, now + 1000);
  assert.equal(deck2.length, 5);
  assert.ok(deck2.every(c => c.ephemeral === true));
  assert.equal(new Set(deck2.map(c => c.q)).size, 5, 'las tarjetas efímeras deben estar deduplicadas en la ronda');

  // 3) Acertar una efímera mueve dominio (recordAttempt) SIN tocar engine.state.leitner
  const masteryBeforePass = eng.state.skills.add_carry_1.mastery;
  const passRes = recordAutomateCardResult({ engineInstance: eng, card: deck2[0], ok: true, ms: 2600 });
  assert.equal(passRes.ephemeral, true);
  assert.equal(passRes.seededToBox1, false);
  assert.equal(JSON.stringify(eng.state.leitner), leitnerBefore, 'acertar efímera no debe modificar engine.state.leitner');
  assert.ok(eng.state.skills.add_carry_1.mastery > masteryBeforePass);

  // 4) Fallar una efímera la siembra en Caja 1 para repaso espaciado
  const failCard = deck2[1];
  const failRes = recordAutomateCardResult({ engineInstance: eng, card: failCard, ok: false, ms: 4000 });
  assert.equal(failRes.ephemeral, true);
  assert.equal(failRes.seededToBox1, true);
  assert.equal(failRes.newBox, 1);
  assert.equal(eng.state.leitner.length, leitnerCountBefore + 1);
  const seeded = eng.state.leitner.find(c => c.skillId === 'add_carry_1' && c.q === failCard.q);
  assert.ok(seeded);
  assert.equal(seeded.box, 1);
  assert.equal(seeded.nextDue, 0);
});

test('Ítem 3 (readChoices): Predecir R1/R2 y Nombrar Q1/Q2 leen opciones automáticamente solo cuando readChoices está activo', () => {
  const r2Off = formatSpokenWithChoices(ADD_CARRY_PHRASES.predict.r2Prompt, PREDICT_ROUND_OPTIONS[1], false);
  assert.equal(r2Off, ADD_CARRY_PHRASES.predict.r2Prompt);

  const r2On = formatSpokenWithChoices(ADD_CARRY_PHRASES.predict.r2Prompt, PREDICT_ROUND_OPTIONS[1], true);
  assert.match(r2On, /Opción 1: 2 barras azules/);
  assert.match(r2On, /Opción 2: 3 barras azules/);
  assert.match(r2On, /Opción 3: 4 barras azules/);

  const q2Base = `${ADD_CARRY_PHRASES.name.q1Right} ${ADD_CARRY_PHRASES.name.q2Prompt}`;
  const q2Off = formatSpokenWithChoices(q2Base, NAME_Q2_OPTIONS, false);
  assert.equal(q2Off, q2Base);

  const q2On = formatSpokenWithChoices(q2Base, NAME_Q2_OPTIONS, true);
  assert.match(q2On, /Opción 1: Por las Unidades \(derecha\)/);
  assert.match(q2On, /Opción 2: Por las Decenas \(izquierda\)/);

  const q1On = formatSpokenWithChoices(ADD_CARRY_PHRASES.name.q1Prompt, NAME_Q1_OPTIONS, true);
  assert.match(q1On, /Opción 1: 1 Decena/);

  // Contrato estático en la plantilla: tanto #mtPredNextRound (R2+) como [data-nq1] (Q2) usan formatSpokenWithChoices con engine.state.readChoices
  const templateSrc = readFileSync(resolve('tutor/cycle-template.js'), 'utf8');
  assert.match(templateSrc, /formatSpokenWithChoices\(\s*nextCfg\.prompt,\s*nextCfg\.options,\s*engine\.state\.readChoices\s*\)/);
  assert.match(templateSrc, /formatSpokenWithChoices\(q2Base,\s*nameCfg\.q2Options,\s*engine\.state\.readChoices\)/);
});

test('Velocidad en Automatizar: en la primera ronda (phaseDone.challenge=false) ms no pesa en dominio ni Leitner; después en Flashcards sí pesa', () => {
  // 1) Primera ronda: comparar niño lento con papel (65s) vs rápido (1.5s) → mismo dominio, mismo avance de caja, fast=false
  const engSlow = new AdaptiveEngine(createMemoryStorage());
  const engFast = new AdaptiveEngine(createMemoryStorage());
  const deckSlow = buildAutomateDeck(engSlow, 'add_carry_1', 5);
  const deckFast = buildAutomateDeck(engFast, 'add_carry_1', 5);

  const resSlow = recordAutomateCardResult({ engineInstance: engSlow, card: deckSlow[0], ok: true, ms: 65000 });
  const resFast = recordAutomateCardResult({ engineInstance: engFast, card: deckFast[0], ok: true, ms: 1500 });

  assert.equal(resSlow.ignoreSpeed, true);
  assert.equal(resFast.ignoreSpeed, true);
  assert.equal(resSlow.newBox, 2);
  assert.equal(resFast.newBox, 2);
  assert.equal(resSlow.review.evalRes.fast, false);
  assert.equal(resFast.review.evalRes.fast, false);
  assert.equal(
    engSlow.state.skills.add_carry_1.mastery,
    engFast.state.skills.add_carry_1.mastery,
    'en la primera ronda de Automatizar la velocidad no debe alterar el dominio'
  );

  // 2) Tras completar la primera ronda (o en Flashcards normales), la fluidez (ms) vuelve a premiar respuestas rápidas
  engFast.markPhaseDone('add_carry_1', 'challenge');
  const prevMastery = engFast.state.skills.add_carry_1.mastery;
  const afterFast = recordAutomateCardResult({ engineInstance: engFast, card: deckFast[1], ok: true, ms: 1800 });
  assert.equal(afterFast.ignoreSpeed, false);
  assert.equal(afterFast.review.evalRes.fast, true);
  assert.ok(engFast.state.skills.add_carry_1.mastery - prevMastery > 0.2, 'después de la 1ª ronda, el acierto rápido vuelve a dar bono de fluidez');
});

test('Dificultad en Automatizar: ordena la ronda de más fácil a más difícil y evita doble llevada al inicio', () => {
  const eng = new AdaptiveEngine(createMemoryStorage());
  // Inyectamos intencionalmente una tarjeta con doble llevada (68 + 57 = 125) y una 2d+2d antes de una fácil (16 + 7)
  eng.state.leitner = [
    { id: 'hard_dbl', skillId: 'add_carry_1', q: '68 + 57', a: 125, box: 1, nextDue: 0, seen: 0, ok: 0 },
    { id: 'mid_2d', skillId: 'add_carry_1', q: '38 + 15', a: 53, box: 1, nextDue: 0, seen: 0, ok: 0 },
    { id: 'easy_1', skillId: 'add_carry_1', q: '16 + 7', a: 23, box: 1, nextDue: 0, seen: 0, ok: 0 },
    { id: 'easy_2', skillId: 'add_carry_1', q: '27 + 5', a: 32, box: 1, nextDue: 0, seen: 0, ok: 0 },
    { id: 'mid_2d_a', skillId: 'add_carry_1', q: '29 + 14', a: 43, box: 1, nextDue: 0, seen: 0, ok: 0 },
  ];

  assert.equal(countCarriesOrBorrows(68, 57, '+'), 2);
  assert.equal(countCarriesOrBorrows(16, 7, '+'), 1);

  const deck = buildAutomateDeck(eng, 'add_carry_1', 5);
  assert.equal(deck.length, 5);
  assert.equal(deck[0].q, '16 + 7', 'la tarjeta más sencilla debe ir primero');
  assert.equal(deck[1].q, '27 + 5');
  assert.equal(deck[4].q, '68 + 57', 'una doble llevada nunca debe ir al inicio');

  for (let i = 1; i < deck.length; i++) {
    assert.ok(
      scoreAutomateCardDifficulty(deck[i - 1]) <= scoreAutomateCardDifficulty(deck[i]),
      `dificultad debe ser no decreciente: ${deck[i - 1].q} <= ${deck[i].q}`
    );
  }
});




