// Compuerta de Padres — Multiplicaciones variadas para adultos con bloqueo temporal tras 3 fallos
// Protege configuración 3D, duración de sesión, reporte y reinicio de progreso en escritorio y táctil.

import { sfxStep, sfxSuccess, sfxNeutral } from './feedback.js';

export const PARENT_GATE_STORAGE_KEY = 'mathcraft_parent_gate_lock_v1';
export const PARENT_GATE_MAX_ATTEMPTS = 3;
export const PARENT_GATE_LOCK_MS = 3 * 60 * 1000; // 3 minutos

const FACTOR_A = [12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29];
const FACTOR_B = [3, 4, 5, 6, 7, 8, 9];

// Compatibilidad: catálogo completo de combinaciones (17 × 7 = 119 operaciones variadas)
export const PARENT_GATE_POOL = FACTOR_A.flatMap(a => FACTOR_B.map(b => [a, b]));

export function createParentGateChallenge(opts = {}) {
  const randomFn = typeof opts === 'function' ? opts : (opts.randomFn || Math.random);
  const excludePrompt = typeof opts === 'object' && opts ? opts.excludePrompt : null;

  let a = 14;
  let b = 6;
  let prompt = '';
  for (let tries = 0; tries < 8; tries++) {
    const idxA = Math.min(FACTOR_A.length - 1, Math.max(0, Math.floor(randomFn() * FACTOR_A.length)));
    const idxB = Math.min(FACTOR_B.length - 1, Math.max(0, Math.floor(randomFn() * FACTOR_B.length)));
    a = FACTOR_A[idxA];
    b = FACTOR_B[idxB];
    prompt = `${a} × ${b}`;
    if (!excludePrompt || prompt !== excludePrompt) break;
  }

  return {
    a,
    b,
    answer: a * b,
    prompt,
  };
}

export function verifyParentGateAnswer(challenge, input) {
  if (!challenge || typeof challenge.answer !== 'number') return false;
  const trimmed = String(input ?? '').trim();
  if (!/^\d{1,4}$/.test(trimmed)) return false;
  return Number.parseInt(trimmed, 10) === challenge.answer;
}

export function formatLockCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function createParentGateController(opts = {}) {
  const storage = opts.storage !== undefined
    ? opts.storage
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  const nowFn = opts.now || (() => Date.now());
  const maxAttempts = opts.maxAttempts || PARENT_GATE_MAX_ATTEMPTS;
  const lockMs = opts.lockMs || PARENT_GATE_LOCK_MS;

  function readState() {
    try {
      const raw = storage?.getItem(PARENT_GATE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          failedAttempts: Math.max(0, Number(parsed?.failedAttempts) || 0),
          lockUntil: Math.max(0, Number(parsed?.lockUntil) || 0),
        };
      }
    } catch (_) {}
    return { failedAttempts: 0, lockUntil: 0 };
  }

  function writeState(st) {
    try {
      storage?.setItem(PARENT_GATE_STORAGE_KEY, JSON.stringify(st));
    } catch (_) {}
  }

  function getLockStatus() {
    const now = nowFn();
    const st = readState();
    if (st.lockUntil > now) {
      return {
        locked: true,
        remainingMs: st.lockUntil - now,
        failedAttempts: st.failedAttempts,
        attemptsLeft: 0,
        lockUntil: st.lockUntil,
      };
    }
    if (st.lockUntil > 0 && st.lockUntil <= now) {
      writeState({ failedAttempts: 0, lockUntil: 0 });
      return {
        locked: false,
        remainingMs: 0,
        failedAttempts: 0,
        attemptsLeft: maxAttempts,
        lockUntil: 0,
      };
    }
    return {
      locked: false,
      remainingMs: 0,
      failedAttempts: st.failedAttempts,
      attemptsLeft: Math.max(1, maxAttempts - st.failedAttempts),
      lockUntil: 0,
    };
  }

  function recordAttempt(challenge, input) {
    const status = getLockStatus();
    if (status.locked) {
      return { ok: false, ...status };
    }
    if (verifyParentGateAnswer(challenge, input)) {
      writeState({ failedAttempts: 0, lockUntil: 0 });
      return {
        ok: true,
        locked: false,
        remainingMs: 0,
        failedAttempts: 0,
        attemptsLeft: maxAttempts,
        lockUntil: 0,
      };
    }

    const nextFails = status.failedAttempts + 1;
    if (nextFails >= maxAttempts) {
      const lockUntil = nowFn() + lockMs;
      writeState({ failedAttempts: 0, lockUntil });
      return {
        ok: false,
        locked: true,
        remainingMs: lockMs,
        failedAttempts: maxAttempts,
        attemptsLeft: 0,
        lockUntil,
      };
    }

    writeState({ failedAttempts: nextFails, lockUntil: 0 });
    return {
      ok: false,
      locked: false,
      remainingMs: 0,
      failedAttempts: nextFails,
      attemptsLeft: maxAttempts - nextFails,
      lockUntil: 0,
    };
  }

  function reset() {
    writeState({ failedAttempts: 0, lockUntil: 0 });
  }

  return { getLockStatus, recordAttempt, reset };
}

export function mountParentGate(container, { onUnlock, onCancel } = {}) {
  const controller = createParentGateController();
  let challenge = createParentGateChallenge();
  let inputVal = '';
  let feedbackMsg = '';
  let lockTimerId = null;

  function stopLockTimer() {
    if (lockTimerId) {
      clearInterval(lockTimerId);
      lockTimerId = null;
    }
  }

  function ensureLockTimer() {
    const status = controller.getLockStatus();
    if (!status.locked) {
      stopLockTimer();
      return;
    }
    if (lockTimerId) return;
    lockTimerId = setInterval(() => {
      if (!container.isConnected) {
        stopLockTimer();
        return;
      }
      const cur = controller.getLockStatus();
      if (!cur.locked) {
        stopLockTimer();
        feedbackMsg = '';
        inputVal = '';
        challenge = createParentGateChallenge({ excludePrompt: challenge.prompt });
        render();
        return;
      }
      const cdEl = container.querySelector('#mtGateCountdown');
      if (cdEl) cdEl.textContent = formatLockCountdown(cur.remainingMs);
    }, 500);
  }

  function submit() {
    if (!inputVal.length) return;
    const res = controller.recordAttempt(challenge, inputVal);
    if (res.ok) {
      sfxSuccess();
      stopLockTimer();
      window.removeEventListener('keydown', onKeyDown);
      onUnlock?.();
      return;
    }
    sfxNeutral();
    inputVal = '';
    if (res.locked) {
      feedbackMsg = '';
      render();
      ensureLockTimer();
    } else {
      challenge = createParentGateChallenge({ excludePrompt: challenge.prompt });
      const restLabel = res.attemptsLeft === 1 ? '1 intento restante' : `${res.attemptsLeft} intentos restantes`;
      feedbackMsg = `Resultado incorrecto (${restLabel}). Nueva operación lista.`;
      render();
    }
  }

  function handleKey(k) {
    if (controller.getLockStatus().locked) return;
    if (k === 'del') {
      inputVal = inputVal.slice(0, -1);
    } else if (k === 'enter') {
      submit();
      return;
    } else if (inputVal.length < 3 && /^[0-9]$/.test(k)) {
      inputVal += k;
      sfxStep();
    }
    const disp = container.querySelector('#mtGateDisp');
    if (disp) disp.textContent = inputVal || '?';
  }

  function onKeyDown(e) {
    if (!container.isConnected) {
      window.removeEventListener('keydown', onKeyDown);
      stopLockTimer();
      return;
    }
    if (e.key === 'Escape') {
      stopLockTimer();
      window.removeEventListener('keydown', onKeyDown);
      onCancel?.();
      return;
    }
    if (controller.getLockStatus().locked) return;
    if (e.key >= '0' && e.key <= '9') handleKey(e.key);
    else if (e.key === 'Backspace') handleKey('del');
    else if (e.key === 'Enter') handleKey('enter');
  }
  window.addEventListener('keydown', onKeyDown);

  function render() {
    const status = controller.getLockStatus();
    if (status.locked) {
      container.innerHTML = `
        <section class="mt-gate-card" aria-label="Compuerta para adultos bloqueada">
          <div class="mt-gate-icon" aria-hidden="true">⏳</div>
          <h2>Acceso bloqueado temporalmente</h2>
          <p class="mt-muted">Se superaron los ${PARENT_GATE_MAX_ATTEMPTS} intentos fallidos. Espera unos minutos antes de volver a intentar:</p>
          <div class="mt-gate-eq mt-tabular" id="mtGateCountdown">${formatLockCountdown(status.remainingMs)}</div>
          <div class="mt-action-row" style="justify-content:center;margin-top:16px">
            <button type="button" class="mt-btn-sec" id="mtGateCancel">Volver a Lecciones</button>
          </div>
        </section>
      `;
      container.querySelector('#mtGateCancel')?.addEventListener('click', () => {
        sfxStep();
        stopLockTimer();
        window.removeEventListener('keydown', onKeyDown);
        onCancel?.();
      });
      ensureLockTimer();
      return;
    }

    container.innerHTML = `
      <section class="mt-gate-card" aria-label="Compuerta para adultos">
        <div class="mt-gate-icon" aria-hidden="true">🔒</div>
        <h2>Zona de Padres y Maestros</h2>
        <p class="mt-muted">Para entrar al reporte, cambiar el modo 3D o reiniciar el progreso, resuelve esta multiplicación:</p>
        <div class="mt-gate-eq mt-tabular">${challenge.prompt} = ?</div>
        <div class="mt-input-display mt-gate-disp" id="mtGateDisp">${inputVal || '?'}</div>
        ${feedbackMsg ? `<div class="mt-gate-msg" role="alert">${feedbackMsg}</div>` : ''}
        <div class="mt-pad-grid mt-gate-pad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'enter'].map(k => `
            <button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-gk="${k}">
              ${k === 'del' ? '⌫' : k === 'enter' ? 'Entrar' : k}
            </button>
          `).join('')}
        </div>
        <div class="mt-action-row" style="justify-content:center;margin-top:14px">
          <button type="button" class="mt-btn-sec" id="mtGateNew">Otra cuenta</button>
          <button type="button" class="mt-btn-sec" id="mtGateCancel">Volver a Lecciones</button>
        </div>
      </section>
    `;

    container.querySelectorAll('[data-gk]').forEach(btn => {
      btn.addEventListener('click', () => handleKey(btn.dataset.gk));
    });
    container.querySelector('#mtGateNew')?.addEventListener('click', () => {
      sfxStep();
      challenge = createParentGateChallenge({ excludePrompt: challenge.prompt });
      inputVal = '';
      feedbackMsg = '';
      render();
    });
    container.querySelector('#mtGateCancel')?.addEventListener('click', () => {
      sfxStep();
      stopLockTimer();
      window.removeEventListener('keydown', onKeyDown);
      onCancel?.();
    });
  }

  render();
  return () => {
    stopLockTimer();
    window.removeEventListener('keydown', onKeyDown);
  };
}
