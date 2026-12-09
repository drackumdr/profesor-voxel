// Controlador puro del temporizador de sesión corta:
// - Nunca interrumpe una fase o ronda activa al cumplirse el tiempo.
// - Muestra un aviso suave y difiere el cierre hasta terminar la ronda o pulsar "Cerrar sesión".

export const ACTIVE_ROUND_TABS = new Set(['practice', 'flashcards', 'lesson_challenge']);
export const PAUSED_TIMER_TABS = new Set(['playground', 'arcade', 'parents', 'diagnostic', 'session_done']);

export function isTabInActiveRound(tab) {
  return ACTIVE_ROUND_TABS.has(tab);
}

export function isTimerPausedForTab(tab) {
  return PAUSED_TIMER_TABS.has(tab);
}

export function evaluateSessionTimer({
  tab = 'lessons',
  elapsedSec = 0,
  targetSec = 300,
  sessionSolved = 0,
  minSolved = 3,
  hasActivePhase = false,
} = {}) {
  if (isTimerPausedForTab(tab)) {
    return {
      goalReached: false,
      shouldCloseNow: false,
      deferUntilRoundEnd: false,
      clockText: '',
    };
  }

  const safeElapsed = Math.max(0, Math.floor(Number(elapsedSec) || 0));
  const safeTarget = Math.max(1, Math.floor(Number(targetSec) || 300));
  const rem = Math.max(0, safeTarget - safeElapsed);
  const goalReached = safeElapsed >= safeTarget && sessionSolved >= minSolved;
  const inActive = Boolean(hasActivePhase) || isTabInActiveRound(tab);

  if (goalReached && inActive) {
    return {
      goalReached: true,
      shouldCloseNow: false,
      deferUntilRoundEnd: true,
      clockText: 'Meta alcanzada · termina esta ronda',
    };
  }

  if (goalReached) {
    return {
      goalReached: true,
      shouldCloseNow: true,
      deferUntilRoundEnd: false,
      clockText: 'Meta de sesión alcanzada',
    };
  }

  return {
    goalReached: false,
    shouldCloseNow: false,
    deferUntilRoundEnd: false,
    clockText: rem > 0
      ? `Sesión ${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`
      : 'Meta de sesión alcanzada',
  };
}
