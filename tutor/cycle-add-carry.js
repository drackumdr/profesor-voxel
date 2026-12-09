// Envoltorio fino de compatibilidad para `add_carry_1` sobre la plantilla basada en datos
// (tutor/cycle-template.js + tutor/cycle-configs.js). No duplica lógica de UI ni estado.

import { ADD_CARRY_PHRASES } from './phrases.js';
import {
  ADD_CARRY_1_CONFIG,
  ADD_CARRY_AUTOMATE_SEEDS,
  ADD_CARRY_PREDICT_OPTIONS,
  ADD_CARRY_NAME_Q1_OPTIONS,
  ADD_CARRY_NAME_Q2_OPTIONS,
} from './cycle-configs.js';
import {
  FIVE_PHASE_ORDER,
  NON_MASTERY_PHASES,
  shouldShowPaperIntro,
  markPaperIntroSeen,
  resetPaperIntroForTest,
  parseBinaryArithmeticCard,
  countCarriesOrBorrows,
  scoreAutomateCardDifficulty,
  evaluateOperateFailure as evaluateTemplateOperateFailure,
  recordPhaseOutcome,
  buildAutomateDeck as buildTemplateAutomateDeck,
  recordAutomateCardResult,
  formatSpokenWithChoices,
  mountFivePhaseCycle,
} from './cycle-template.js';

export const ADD_CARRY_PHASES = FIVE_PHASE_ORDER;
export {
  ADD_CARRY_PHRASES,
  NON_MASTERY_PHASES,
  shouldShowPaperIntro,
  markPaperIntroSeen,
  resetPaperIntroForTest,
  parseBinaryArithmeticCard,
  countCarriesOrBorrows,
  scoreAutomateCardDifficulty,
  recordPhaseOutcome,
  recordAutomateCardResult,
  formatSpokenWithChoices,
};

export const PREDICT_ROUND_OPTIONS = ADD_CARRY_PREDICT_OPTIONS;
export const NAME_Q1_OPTIONS = ADD_CARRY_NAME_Q1_OPTIONS;
export const NAME_Q2_OPTIONS = ADD_CARRY_NAME_Q2_OPTIONS;

export function evaluateOperateFailure(opts = {}) {
  return evaluateTemplateOperateFailure({
    fallbackPrereq: ADD_CARRY_1_CONFIG.operate.fallbackPrereq,
    offerMessage: ADD_CARRY_PHRASES.operate.twoFailsOffer,
    ...opts,
  });
}

export function buildAutomateDeck(engineInstance, skillId = 'add_carry_1', count = 5, now = Date.now()) {
  const seeds = skillId === 'add_carry_1' ? ADD_CARRY_AUTOMATE_SEEDS : [];
  return buildTemplateAutomateDeck(engineInstance, skillId, count, now, seeds);
}

export function mountAddCarryCycle(container, skillId = 'add_carry_1', callbacks = {}) {
  return mountFivePhaseCycle(container, ADD_CARRY_1_CONFIG, callbacks);
}
