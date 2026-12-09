import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AVATAR_EXPRESSIONS,
  resolveAvatarExpression,
  renderTutorAvatar,
  getSharedAudioContext,
  playTone,
  _resetAudioFallbackForTest,
} from '../tutor/feedback.js';

test('Avatar Profesor Voxel soporta las 4 expresiones canónicas (explica, anima, piensa, celebra)', () => {
  assert.deepEqual(AVATAR_EXPRESSIONS, ['explica', 'anima', 'piensa', 'celebra']);

  for (const expr of AVATAR_EXPRESSIONS) {
    assert.equal(resolveAvatarExpression(expr), expr);
    const svg = renderTutorAvatar(expr, 64);
    assert.ok(svg.includes(`data-expr="${expr}"`), `Debe incluir data-expr="${expr}"`);
    assert.ok(svg.includes(`mt-expr-${expr}`), `Debe incluir clase mt-expr-${expr}`);
    assert.ok(svg.includes('<svg viewBox="0 0 64 64"'), 'Debe renderizar SVG válido');
  }
});

test('Avatar Profesor Voxel conserva compatibilidad con todos los alias heredados de Profe Bit', () => {
  const expected = {
    neutral: 'explica',
    animado: 'anima',
    feliz: 'anima',
    pensando: 'piensa',
    celebrando: 'celebra',
  };

  for (const [legacyMood, canonical] of Object.entries(expected)) {
    assert.equal(resolveAvatarExpression(legacyMood), canonical);
    const html = renderTutorAvatar(legacyMood, 56);
    assert.ok(html.includes(`mt-mood-${legacyMood}`), `Debe conservar clase heredada mt-mood-${legacyMood}`);
    assert.ok(html.includes(`data-expr="${canonical}"`), `Debe resolver ${legacyMood} -> ${canonical}`);
    assert.ok(html.includes('width="56" height="56"'));
  }

  // Fallback seguro para un estado desconocido
  assert.equal(resolveAvatarExpression('desconocido'), 'explica');
});

test('AudioContext unificado reutiliza el contexto compartido, reanuda en Safari/iOS y activa respaldo seguro si falla', () => {
  function makeMockCtx({ state = 'running', throwOnOsc = false } = {}) {
    return {
      state,
      currentTime: 0,
      destination: {},
      resumedCount: 0,
      playedOscCount: 0,
      resume() {
        this.resumedCount += 1;
        this.state = 'running';
        return Promise.resolve();
      },
      createOscillator() {
        if (throwOnOsc) throw new Error('Simulated shared AudioContext failure');
        this.playedOscCount += 1;
        return {
          type: 'sine',
          frequency: { value: 440 },
          connect() {},
          start() {},
          stop() {},
        };
      },
      createGain() {
        return {
          gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
        };
      },
    };
  }

  const prevWindow = globalThis.window;
  let createdFallbackCount = 0;
  let lastFallback = null;

  try {
    _resetAudioFallbackForTest();
    const sharedCtx = makeMockCtx({ state: 'interrupted' }); // estado típico en Safari/iOS

    globalThis.window = {
      __MathCraftAudioCtx: sharedCtx,
      AudioContext: class MockAC {
        constructor() {
          createdFallbackCount += 1;
          lastFallback = makeMockCtx({ state: 'running' });
          return lastFallback;
        }
      },
    };

    // 1) Reutiliza el mismo contexto compartido y lo reanuda si estaba interrupted/suspended
    const acquired = getSharedAudioContext();
    assert.equal(acquired, sharedCtx);
    assert.equal(sharedCtx.resumedCount, 1);
    assert.equal(createdFallbackCount, 0);

    playTone([60, 64], 'triangle', 0.08, 0.05);
    assert.equal(sharedCtx.playedOscCount, 2);

    // 2) Respaldo seguro: si el contexto compartido falla al reproducir, usa contexto local independiente
    const brokenShared = makeMockCtx({ state: 'running', throwOnOsc: true });
    globalThis.window.__MathCraftAudioCtx = brokenShared;
    assert.doesNotThrow(() => playTone([67], 'sine', 0.06, 0.05));
    assert.equal(createdFallbackCount, 1);
    assert.equal(lastFallback.playedOscCount, 1);
  } finally {
    _resetAudioFallbackForTest();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
