// Configuraciones declarativas por habilidad para la plantilla de 5 fases (tutor/cycle-template.js)
// Cada habilidad define motor, textos vía phrases.js, predicciones, ejemplo de Nombrar, Operar y Automatizar.

import { ADD_CARRY_PHRASES, SUB_BORROW_PHRASES } from './phrases.js';

export const ADD_CARRY_AUTOMATE_SEEDS = Object.freeze([
  { id: 'ac1_16_7', q: '16 + 7', a: 23 },
  { id: 'ac1_18_6', q: '18 + 6', a: 24 },
  { id: 'ac1_19_6', q: '19 + 6', a: 25 },
  { id: 'ac1_27_5', q: '27 + 5', a: 32 },
  { id: 'ac1_25_8', q: '25 + 8', a: 33 },
  { id: 'ac1_39_4', q: '39 + 4', a: 43 },
]);

export const ADD_CARRY_PREDICT_OPTIONS = Object.freeze([
  Object.freeze([
    { id: 'new_bar', label: 'Se forma 1 barra azul nueva y sobran fichas', isMatch: true },
    { id: 'same', label: 'No pasa nada, se quedan igual', isMatch: false },
    { id: 'gone', label: 'Desaparecen todas las fichas', isMatch: false },
  ]),
  Object.freeze([
    { id: 'b2', label: '2 barras azules', isMatch: false },
    { id: 'b3', label: '3 barras azules', isMatch: true },
    { id: 'b4', label: '4 barras azules', isMatch: false },
  ]),
]);

export const ADD_CARRY_NAME_Q1_OPTIONS = Object.freeze([
  { id: 'ten_u', label: '1 Decena (las 10 Unidades que juntó el imán)', ok: true },
  { id: 'gift', label: '1 Unidad extra de regalo', ok: false },
]);

export const ADD_CARRY_NAME_Q2_OPTIONS = Object.freeze([
  { id: 'units', label: 'Por las Unidades (derecha)', ok: true },
  { id: 'tens', label: 'Por las Decenas (izquierda)', ok: false },
]);

export const ADD_CARRY_1_CONFIG = Object.freeze({
  skillId: 'add_carry_1',
  engine: 'fusion',
  triggerAction: 'fuse',
  phrases: {
    play: {
      intro: ADD_CARRY_PHRASES.play.intro,
      moreTiles: ADD_CARRY_PHRASES.play.moreTiles,
      readyAction: ADD_CARRY_PHRASES.play.readyMagnet,
      firstAction: ADD_CARRY_PHRASES.play.firstFuse,
      extraAction: ADD_CARRY_PHRASES.play.extraFuse,
      secondaryAction: ADD_CARRY_PHRASES.play.explode,
    },
    name: {
      intro: ADD_CARRY_PHRASES.name.intro,
      afterAction: ADD_CARRY_PHRASES.name.afterFuse,
      q1Prompt: ADD_CARRY_PHRASES.name.q1Prompt,
      q1Wrong: ADD_CARRY_PHRASES.name.q1Wrong,
      q1Right: ADD_CARRY_PHRASES.name.q1Right,
      q2Prompt: ADD_CARRY_PHRASES.name.q2Prompt,
      q2Wrong: ADD_CARRY_PHRASES.name.q2Wrong,
      q2Right: ADD_CARRY_PHRASES.name.q2Right,
    },
    paperIntro: ADD_CARRY_PHRASES.paperIntro,
    operate: ADD_CARRY_PHRASES.operate,
    automate: ADD_CARRY_PHRASES.automate,
  },
  play: {
    initialState: { h: 0, t: 0, o: 7 },
    showHundreds: false,
    showPlusFive: true,
    heading: 'Explora con las manos',
    description: 'Agrega fichas amarillas en la caja derecha. Cuando llegues a 10, aparecerá el imán mágico.',
    statLabel: 'Fusiones hechas',
    readyCta: '¡Listo! Ir a Predecir →',
    onChangeHint: (st) => {
      if (st.o >= 10) return 'readyAction';
      if (st.o > 7) return 'moreTiles';
      return null;
    },
  },
  predict: {
    pickPrompt: 'Elige tu predicción y luego compruébala con el imán.',
    verifyPrompt: 'Ahora toca el botón del imán en la caja para comprobarlo.',
    verifiedPrompt: '¡Ya lo comprobaste con el imán!',
    rounds: [
      {
        initialState: { h: 0, t: 1, o: 13 },
        prompt: ADD_CARRY_PHRASES.predict.r1Prompt,
        afterPickMatch: ADD_CARRY_PHRASES.predict.r1AfterPickMatch,
        afterPickCuriosity: ADD_CARRY_PHRASES.predict.r1AfterPickCuriosity,
        afterAction: ADD_CARRY_PHRASES.predict.r1AfterFuse,
        options: ADD_CARRY_PREDICT_OPTIONS[0],
      },
      {
        initialState: { h: 0, t: 2, o: 12 },
        prompt: ADD_CARRY_PHRASES.predict.r2Prompt,
        afterPickMatch: ADD_CARRY_PHRASES.predict.r2AfterPickMatch,
        afterPickCuriosity: ADD_CARRY_PHRASES.predict.r2AfterPickCuriosity,
        afterAction: ADD_CARRY_PHRASES.predict.r2AfterFuse,
        options: ADD_CARRY_PREDICT_OPTIONS[1],
      },
    ],
  },
  name: {
    initialState: { h: 0, t: 3, o: 12 },
    demoProb: {
      skillId: 'add_carry_1',
      type: 'add',
      op: '+',
      a: 27,
      b: 15,
      answer: 42,
      text: '27 + 15',
      vertical: true,
      steps: [
        { col: 0, digit: 2, carryOut: 1, res: [2], short: '7 + 5 = 12 → escribe 2, lleva 1' },
        { col: 1, digit: 4, carryIn: 1, res: [2, 4], short: '2 + 1 + 1 = 4' },
      ],
    },
    overrideResAfterAction: [2, 4],
    preActionHeading: 'Conecta bloques y números',
    preActionDesc: 'Toca <strong>🧲 Imán 10U → 1D</strong> en las cajas para ver aparecer el <strong>+1</strong> arriba de las Decenas.',
    doneHeading: '¡Vocabulario listo!',
    doneDesc: 'Ya conectaste el Imán 10U → 1D con escribir <strong>+1 (Llevo 1)</strong> en la columna de Decenas.',
    q1Options: ADD_CARRY_NAME_Q1_OPTIONS,
    q2Options: ADD_CARRY_NAME_Q2_OPTIONS,
  },
  paperIntroNoteHtml: 'No es obligatorio, pero anotar el <strong>+1</strong> en tu cuaderno ayuda a que nunca se te olvide.',
  operate: {
    targetCount: 3,
    fallbackPrereq: 'add_no_carry',
    hintFallback: 'Empieza por las Unidades y anota +1 en Decenas.',
    blocksBtnLabel: '🧲 Ver con bloques',
  },
  automate: {
    count: 5,
    seedCards: ADD_CARRY_AUTOMATE_SEEDS,
    fallbackQuestion: '27 + 5',
    doneHeading: '¡Ciclo de Suma con Llevada completado!',
  },
});

export const SUB_BORROW_AUTOMATE_SEEDS = Object.freeze([
  { id: 'sb1_21_4', q: '21 − 4', a: 17 },
  { id: 'sb1_22_7', q: '22 − 7', a: 15 },
  { id: 'sb1_24_6', q: '24 − 6', a: 18 },
  { id: 'sb1_32_5', q: '32 − 5', a: 27 },
  { id: 'sb1_34_8', q: '34 − 8', a: 26 },
  { id: 'sb1_41_6', q: '41 − 6', a: 35 },
]);

export const SUB_BORROW_PREDICT_OPTIONS = Object.freeze([
  Object.freeze([
    { id: 'one_bar_ten', label: 'Queda 1 barra azul y aparecen 10 fichas amarillas nuevas', isMatch: true },
    { id: 'same', label: 'No cambia nada, todo se queda igual', isMatch: false },
    { id: 'gone', label: 'Desaparecen las fichas amarillas', isMatch: false },
  ]),
  Object.freeze([
    { id: 'b2', label: '2 barras azules', isMatch: false },
    { id: 'b3', label: '3 barras azules', isMatch: true },
    { id: 'b4', label: '4 barras azules', isMatch: false },
  ]),
]);

export const SUB_BORROW_NAME_Q1_OPTIONS = Object.freeze([
  { id: 'ten_u', label: '10 Unidades (la Decena que se desagrupó)', ok: true },
  { id: 'one_u', label: 'Solo 1 Unidad', ok: false },
]);

export const SUB_BORROW_NAME_Q2_OPTIONS = Object.freeze([
  { id: 'minus_one', label: 'Se queda con 1 Decena menos', ok: true },
  { id: 'unchanged', label: 'Se queda igual, no cambia', ok: false },
]);

export const SUB_BORROW_1_CONFIG = Object.freeze({
  skillId: 'sub_borrow_1',
  engine: 'fusion',
  triggerAction: 'explode',
  phrases: {
    play: {
      intro: SUB_BORROW_PHRASES.play.intro,
      firstAction: SUB_BORROW_PHRASES.play.firstExplode,
      extraAction: SUB_BORROW_PHRASES.play.extraExplode,
      secondaryAction: SUB_BORROW_PHRASES.play.fuse,
    },
    name: {
      intro: SUB_BORROW_PHRASES.name.intro,
      afterAction: SUB_BORROW_PHRASES.name.afterExplode,
      q1Prompt: SUB_BORROW_PHRASES.name.q1Prompt,
      q1Wrong: SUB_BORROW_PHRASES.name.q1Wrong,
      q1Right: SUB_BORROW_PHRASES.name.q1Right,
      q2Prompt: SUB_BORROW_PHRASES.name.q2Prompt,
      q2Wrong: SUB_BORROW_PHRASES.name.q2Wrong,
      q2Right: SUB_BORROW_PHRASES.name.q2Right,
    },
    paperIntro: SUB_BORROW_PHRASES.paperIntro,
    operate: SUB_BORROW_PHRASES.operate,
    automate: SUB_BORROW_PHRASES.automate,
  },
  play: {
    initialState: { h: 0, t: 3, o: 2 },
    showHundreds: false,
    showPlusFive: false,
    heading: 'Explora con las manos',
    description: 'Toca el botón de separar en una barra azul para desarmarla en 10 fichas amarillas sueltas.',
    statLabel: 'Barras separadas',
    readyCta: '¡Listo! Ir a Predecir →',
  },
  predict: {
    pickPrompt: 'Elige tu predicción y luego compruébala separando una barra azul.',
    verifyPrompt: 'Ahora toca el botón de separar en la caja azul para comprobarlo.',
    verifiedPrompt: '¡Ya lo comprobaste separando la barra!',
    rounds: [
      {
        initialState: { h: 0, t: 2, o: 3 },
        prompt: SUB_BORROW_PHRASES.predict.r1Prompt,
        afterPickMatch: SUB_BORROW_PHRASES.predict.r1AfterPickMatch,
        afterPickCuriosity: SUB_BORROW_PHRASES.predict.r1AfterPickCuriosity,
        afterAction: SUB_BORROW_PHRASES.predict.r1AfterExplode,
        options: SUB_BORROW_PREDICT_OPTIONS[0],
      },
      {
        initialState: { h: 0, t: 4, o: 1 },
        prompt: SUB_BORROW_PHRASES.predict.r2Prompt,
        afterPickMatch: SUB_BORROW_PHRASES.predict.r2AfterPickMatch,
        afterPickCuriosity: SUB_BORROW_PHRASES.predict.r2AfterPickCuriosity,
        afterAction: SUB_BORROW_PHRASES.predict.r2AfterExplode,
        options: SUB_BORROW_PREDICT_OPTIONS[1],
      },
    ],
  },
  name: {
    initialState: { h: 0, t: 4, o: 2 },
    demoProb: {
      skillId: 'sub_borrow_1',
      type: 'sub',
      op: '−',
      a: 42,
      b: 17,
      answer: 25,
      text: '42 − 17',
      vertical: true,
      steps: [
        { col: 0, digit: 5, borrowOut: 1, effectiveTop: 12, res: [5], short: '12 − 7 = 5 (pide 1D)' },
        { col: 1, digit: 2, borrowIn: 1, effectiveTop: 3, res: [5, 2], short: '3 − 1 = 2' },
      ],
    },
    overrideResAfterAction: [5, 2],
    preActionHeading: 'Conecta bloques y números',
    preActionDesc: 'Toca <strong>Desagrupar 1D → 10U</strong> en las Decenas para ver aparecer <strong>−1</strong> y <strong>+10</strong> en la resta.',
    doneHeading: '¡Vocabulario listo!',
    doneDesc: 'Ya conectaste Desagrupar 1D → 10U con pedir <strong>1 prestado (−1 en Decenas, +10 en Unidades)</strong>.',
    q1Options: SUB_BORROW_NAME_Q1_OPTIONS,
    q2Options: SUB_BORROW_NAME_Q2_OPTIONS,
  },
  paperIntroNoteHtml: 'No es obligatorio, pero tachar la Decena y anotar <strong>+10</strong> en tu cuaderno ayuda a que nunca se te olvide.',
  operate: {
    targetCount: 3,
    fallbackPrereq: 'sub_no_borrow',
    hintFallback: 'Si arriba no alcanza, pide 1 prestado a Decenas para sumar 10 a las Unidades.',
    blocksBtnLabel: '💥 Ver con bloques',
  },
  automate: {
    count: 5,
    seedCards: SUB_BORROW_AUTOMATE_SEEDS,
    fallbackQuestion: '21 − 4',
    doneHeading: '¡Ciclo de Resta con Préstamo completado!',
  },
});

export const FIVE_PHASE_CONFIGS = Object.freeze({
  add_carry_1: ADD_CARRY_1_CONFIG,
  sub_borrow_1: SUB_BORROW_1_CONFIG,
});

export function getFivePhaseConfig(skillId) {
  return FIVE_PHASE_CONFIGS[skillId] || null;
}

export function hasFivePhaseCycle(skillId) {
  return Boolean(FIVE_PHASE_CONFIGS[skillId]);
}
