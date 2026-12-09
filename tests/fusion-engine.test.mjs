import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FusionModel,
  createFusionEngine,
  FUSION_MODES,
  DEFAULT_FUSION_LIMITS,
  THOUSANDS_FUSION_LIMITS,
} from '../tutor/engines/fusion-engine.js';

test('FusionModel: reglas de fusión 10→1 y explosión 1→10 en columnas U/D/C/M', () => {
  const model = new FusionModel({
    mode: 'free',
    showHundreds: true,
    showThousands: true,
    initialState: { m: 0, h: 9, t: 9, o: 12 },
  });

  // 12U + 9D + 9C = 1002
  assert.equal(model.getState().total, 1002);
  assert.equal(model.canFuse('o'), true);
  assert.equal(model.canFuse('t'), false);
  assert.equal(model.canFuse('h'), false);

  // Fusión 10U → 1D: queda 2U, 10D, 9C (mismo valor total: 1002)
  const f1 = model.fuse('o');
  assert.equal(f1.ok, true);
  assert.equal(f1.from, 'o');
  assert.equal(f1.to, 't');
  assert.equal(f1.state.o, 2);
  assert.equal(f1.state.t, 10);
  assert.equal(f1.state.total, 1002);
  assert.equal(model.canFuse('t'), true);

  // Fusión 10D → 1C: queda 2U, 0D, 10C (mismo valor total: 1002)
  const f2 = model.fuse('t');
  assert.equal(f2.ok, true);
  assert.equal(f2.from, 't');
  assert.equal(f2.to, 'h');
  assert.equal(f2.state.t, 0);
  assert.equal(f2.state.h, 10);
  assert.equal(f2.state.total, 1002);
  assert.equal(model.canFuse('h'), true);

  // Fusión 10C → 1M: queda 2U, 0D, 0C, 1M (mismo valor total: 1002)
  const f3 = model.fuse('h');
  assert.equal(f3.ok, true);
  assert.equal(f3.from, 'h');
  assert.equal(f3.to, 'm');
  assert.equal(f3.state.h, 0);
  assert.equal(f3.state.m, 1);
  assert.equal(f3.state.total, 1002);
  assert.equal(f3.state.needsCarry, false);

  // Explosión inversa 1M → 10C → 1C a 10D → 1D a 10U conserva el total exacto
  const e1 = model.explode('m');
  assert.equal(e1.ok, true);
  assert.equal(e1.from, 'm');
  assert.equal(e1.to, 'h');
  assert.equal(e1.state.m, 0);
  assert.equal(e1.state.h, 10);
  assert.equal(e1.state.total, 1002);

  const e2 = model.explode('h');
  assert.equal(e2.ok, true);
  assert.equal(e2.state.h, 9);
  assert.equal(e2.state.t, 10);
  assert.equal(e2.state.total, 1002);

  const e3 = model.explode('t');
  assert.equal(e3.ok, true);
  assert.equal(e3.state.t, 9);
  assert.equal(e3.state.o, 12);
  assert.equal(e3.state.total, 1002);

  // No se puede explotar unidades ni fusionar millares
  assert.equal(model.explode('o').ok, false);
  assert.equal(model.fuse('m').ok, false);
});

test('FusionModel: respeta límites exactos por columna en addTile, removeTile, fuse y explode', () => {
  // Por defecto (sin millares): o<=24, t<=18, h<=9
  const model = new FusionModel({ mode: 'lesson', showHundreds: true });
  assert.deepEqual(model.getState().limits, DEFAULT_FUSION_LIMITS);

  // Límite superior en unidades (24)
  model.addTile('o', 30);
  assert.equal(model.getState().o, 24);
  const noRoom = model.addTile('o', 1);
  assert.equal(noRoom.ok, false);
  assert.equal(noRoom.added, 0);

  // No permite explotar 1D → 10U si o > 14 (24 - 10 = 14)
  model.setState({ h: 1, t: 1, o: 15 });
  assert.equal(model.canExplode('t'), false);
  assert.equal(model.explode('t').ok, false);
  model.removeTile('o', 1); // ahora o = 14
  assert.equal(model.canExplode('t'), true);
  assert.equal(model.explode('t').ok, true);
  assert.equal(model.getState().o, 24);
  assert.equal(model.getState().t, 0);

  // No permite explotar 1C → 10D si t > 8 (18 - 10 = 8)
  model.setState({ h: 2, t: 9, o: 0 });
  assert.equal(model.canExplode('h'), false);
  model.removeTile('t', 1); // t = 8
  assert.equal(model.canExplode('h'), true);
  assert.equal(model.explode('h').ok, true);
  assert.equal(model.getState().t, 18);
  assert.equal(model.getState().h, 1);

  // No permite fusionar 10D → 1C si h ya está en el límite (9)
  model.setState({ h: 9, t: 12, o: 0 });
  assert.equal(model.canFuse('t'), false);
  assert.equal(model.fuse('t').ok, false);

  // Sin allowThousands, h tiene tope 9 y no puede fusionar hacia m
  assert.equal(model.canFuse('h'), false);

  // Con showThousands, h sube a límite 18
  const m4 = new FusionModel({ showThousands: true });
  assert.deepEqual(m4.getState().limits, THOUSANDS_FUSION_LIMITS);
  m4.addTile('h', 25);
  assert.equal(m4.getState().h, 18);

  // removeTile no baja de 0
  m4.removeTile('o', 5);
  assert.equal(m4.getState().o, 0);
});

test('FusionEngine sin estado global: instancias independientes, modos, showSymbols, callbacks y destroy()', () => {
  assert.deepEqual(FUSION_MODES, ['free', 'lesson', 'arcade']);

  const eventsA = [];
  const fuseEventsA = [];
  const explodeEventsA = [];

  const engA = createFusionEngine(null, {
    mode: 'free',
    showSymbols: false,
    enableSound: false,
    initialState: { t: 1, o: 9 },
    onChange: (st, detail) => eventsA.push({ total: st.total, type: detail.type }),
    onFuse: ev => fuseEventsA.push({ from: ev.from, to: ev.to, total: ev.state.total }),
    onExplode: ev => explodeEventsA.push({ from: ev.from, to: ev.to, total: ev.state.total }),
  });

  const engB = createFusionEngine(null, {
    mode: 'arcade',
    showSymbols: true,
    enableSound: false,
    initialState: { h: 2, t: 3, o: 4 },
  });

  // Modos y símbolos aislados por instancia
  assert.equal(engA.getState().mode, 'free');
  assert.equal(engA.getState().showSymbols, false);
  assert.equal(engB.getState().mode, 'arcade');
  assert.equal(engB.getState().showSymbols, true);

  // Operar sobre engA NO afecta a engB
  engA.addTile('o', 1); // 1D, 10U = 20
  engA.fuse('o');       // 2D, 0U = 20
  engA.explode('t');    // 1D, 10U = 20
  engA.setShowSymbols(true);

  assert.equal(engA.getState().total, 20);
  assert.equal(engA.getState().showSymbols, true);
  assert.equal(engB.getState().total, 234);
  assert.equal(engB.getState().h, 2);
  assert.equal(engB.getState().t, 3);
  assert.equal(engB.getState().o, 4);

  assert.deepEqual(fuseEventsA, [{ from: 'o', to: 't', total: 20 }]);
  assert.deepEqual(explodeEventsA, [{ from: 't', to: 'o', total: 20 }]);
  assert.deepEqual(eventsA.map(e => e.type), ['add', 'fuse', 'explode']);

  // destroy() detiene futuras mutaciones y callbacks sin lanzar errores
  engA.destroy();
  const prevLen = eventsA.length;
  assert.equal(engA.addTile('o', 5).ok, false);
  assert.equal(engA.fuse('o').ok, false);
  assert.equal(eventsA.length, prevLen);
});

test('Contrato de envoltorios finos: minigames.js y playground.js delegan en fusion-engine.js sin duplicación', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');

  const mgSrc = readFileSync(resolve('tutor/minigames.js'), 'utf8');
  const pgSrc = readFileSync(resolve('tutor/playground.js'), 'utf8');
  const engSrc = readFileSync(resolve('tutor/engines/fusion-engine.js'), 'utf8');

  // Ambos importan y usan createFusionEngine desde ./engines/fusion-engine.js
  assert.match(mgSrc, /import\s*\{\s*createFusionEngine\s*\}\s*from\s*['"]\.\/engines\/fusion-engine\.js['"]/);
  assert.match(pgSrc, /import\s*\{\s*createFusionEngine\s*\}\s*from\s*['"]\.\/engines\/fusion-engine\.js['"]/);
  assert.match(mgSrc, /createFusionEngine\(/);
  assert.match(pgSrc, /createFusionEngine\(/);

  // Ni minigames.js ni playground.js duplican la lógica de arrastre fantasma ni las cajas de valor posicional
  assert.equal(mgSrc.includes('mt-drag-ghost'), false, 'minigames.js no debe duplicar mt-drag-ghost');
  assert.equal(pgSrc.includes('mt-drag-ghost'), false, 'playground.js no debe duplicar mt-drag-ghost');
  assert.equal(mgSrc.includes('mt-pv-boxes'), false, 'minigames.js no debe renderizar cajas PV directamente');
  assert.equal(pgSrc.includes('mt-pv-boxes'), false, 'playground.js no debe renderizar cajas PV directamente');

  // El motor desacoplado sí contiene Pointer Events + setPointerCapture + mt-drag-ghost + data-box
  assert.equal(engSrc.includes('setPointerCapture'), true);
  assert.equal(engSrc.includes('mt-drag-ghost'), true);
  assert.equal(engSrc.includes('mt-pv-boxes'), true);
  assert.equal(engSrc.includes('data-box='), true);
});

