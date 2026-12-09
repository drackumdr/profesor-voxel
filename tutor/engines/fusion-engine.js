// Motor Desacoplado de Valor Posicional — Columnas U / D / C / M, Arrastre Pointer Events, Fusión 10→1 y Explosión 1→10
// Sin estado global: cada instancia administra su propio estado, DOM y oyentes, y se limpia por completo con destroy().
// Modos soportados: 'free' | 'lesson' | 'arcade'

import { sfxStep, sfxMagnet, sfxSlice } from '../feedback.js';

export const FUSION_MODES = Object.freeze(['free', 'lesson', 'arcade']);
export const FUSION_COLUMNS = Object.freeze(['m', 'h', 't', 'o']);

export const DEFAULT_FUSION_LIMITS = Object.freeze({
  o: 24,
  t: 18,
  h: 9,
  m: 9,
});

export const THOUSANDS_FUSION_LIMITS = Object.freeze({
  o: 24,
  t: 18,
  h: 18,
  m: 9,
});

const FUSE_NEXT = Object.freeze({ o: 't', t: 'h', h: 'm' });
const EXPLODE_PREV = Object.freeze({ t: 'o', h: 't', m: 'h' });

const COL_META = Object.freeze({
  m: {
    name: 'Millares',
    short: 'M',
    value: 1000,
    tileClass: 'mt-pv-cube',
    srcClass: 'cube',
    addLabel: '+1 Millar (1000)',
    addLabelNoSym: '+ bloque grande',
    fuseBtn: null,
    explodeBtn: 'Desagrupar 1M → 10C',
    explodeBtnNoSym: '💥 Separar en 10',
    particleColor: '#14b8a6',
  },
  h: {
    name: 'Centenas',
    short: 'C',
    value: 100,
    tileClass: 'mt-pv-flat',
    srcClass: 'flat',
    addLabel: '+1 Centena (100)',
    addLabelNoSym: '+ placa',
    fuseBtn: '🧲 Imán 10C → 1M',
    fuseBtnNoSym: '🧲 Unir grupo',
    explodeBtn: 'Desagrupar 1C → 10D',
    explodeBtnNoSym: '💥 Separar en 10',
    particleColor: '#c084fc',
  },
  t: {
    name: 'Decenas',
    short: 'D',
    value: 10,
    tileClass: 'mt-pv-rod',
    srcClass: 'rod',
    addLabel: '+1 Decena (10)',
    addLabelNoSym: '+ barra',
    fuseBtn: '🧲 Imán 10D → 1C',
    fuseBtnNoSym: '🧲 Unir grupo',
    explodeBtn: 'Desagrupar 1D → 10U',
    explodeBtnNoSym: '💥 Separar en 10',
    particleColor: '#38bdf8',
  },
  o: {
    name: 'Unidades',
    short: 'U',
    value: 1,
    tileClass: 'mt-pv-unit',
    srcClass: 'unit',
    addLabel: '+1 Unidad (1)',
    addLabelNoSym: '+ ficha',
    fuseBtn: '🧲 Imán 10U → 1D',
    fuseBtnNoSym: '🧲 Unir grupo',
    explodeBtn: null,
    explodeBtnNoSym: null,
    particleColor: '#facc15',
  },
});

function clampInt(val, min, max) {
  const n = Math.floor(Number(val) || 0);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function normalizeMode(mode) {
  return FUSION_MODES.includes(mode) ? mode : 'lesson';
}

function buildLimits(opts = {}) {
  const base = (opts.showThousands || opts.allowThousands) ? THOUSANDS_FUSION_LIMITS : DEFAULT_FUSION_LIMITS;
  const custom = opts.limits || {};
  return {
    o: Math.max(10, Math.floor(Number(custom.o ?? base.o) || base.o)),
    t: Math.max(10, Math.floor(Number(custom.t ?? base.t) || base.t)),
    h: Math.max(1, Math.floor(Number(custom.h ?? base.h) || base.h)),
    m: Math.max(1, Math.floor(Number(custom.m ?? base.m) || base.m)),
  };
}

/**
 * Modelo puro sin DOM ni estado global para columnas U/D/C/M, fusión 10→1 y explosión 1→10.
 * Permite pruebas unitarias directas en Node sin navegador.
 */
export class FusionModel {
  constructor(opts = {}) {
    this.mode = normalizeMode(opts.mode);
    this.showSymbols = opts.showSymbols !== false;
    this.showHundreds = Boolean(opts.showHundreds);
    this.showThousands = Boolean(opts.showThousands);
    this.allowThousands = Boolean(opts.allowThousands || opts.showThousands);
    this.limits = buildLimits({
      showThousands: this.showThousands,
      allowThousands: this.allowThousands,
      limits: opts.limits,
    });

    const init = opts.initialState || {};
    this.counts = {
      m: clampInt(init.m, 0, this.limits.m),
      h: clampInt(init.h, 0, this.limits.h),
      t: clampInt(init.t, 0, this.limits.t),
      o: clampInt(init.o, 0, this.limits.o),
    };
  }

  get total() {
    return this.counts.m * 1000 + this.counts.h * 100 + this.counts.t * 10 + this.counts.o;
  }

  canFuse(fromCol) {
    const toCol = FUSE_NEXT[fromCol];
    if (!toCol) return false;
    if (fromCol === 'h' && !this.allowThousands) return false;
    return this.counts[fromCol] >= 10 && (this.counts[toCol] + 1) <= this.limits[toCol];
  }

  canExplode(fromCol) {
    const toCol = EXPLODE_PREV[fromCol];
    if (!toCol) return false;
    return this.counts[fromCol] >= 1 && (this.counts[toCol] + 10) <= this.limits[toCol];
  }

  getState() {
    const canFuseMap = {
      o: this.canFuse('o'),
      t: this.canFuse('t'),
      h: this.canFuse('h'),
    };
    const canExplodeMap = {
      t: this.canExplode('t'),
      h: this.canExplode('h'),
      m: this.canExplode('m'),
    };
    const needsCarry = this.counts.o >= 10 || this.counts.t >= 10 || (this.allowThousands && this.counts.h >= 10);
    return {
      m: this.counts.m,
      h: this.counts.h,
      t: this.counts.t,
      o: this.counts.o,
      total: this.total,
      needsCarry,
      canFuse: canFuseMap,
      canExplode: canExplodeMap,
      limits: { ...this.limits },
      mode: this.mode,
      showSymbols: this.showSymbols,
      showHundreds: this.showHundreds || this.counts.h > 0 || this.counts.m > 0,
      showThousands: this.showThousands || this.counts.m > 0,
      allowThousands: this.allowThousands,
    };
  }

  setState(next = {}) {
    const prev = { ...this.counts };
    for (const col of FUSION_COLUMNS) {
      if (next[col] !== undefined) {
        this.counts[col] = clampInt(next[col], 0, this.limits[col]);
      }
    }
    const changed = FUSION_COLUMNS.some(col => this.counts[col] !== prev[col]);
    return { changed, state: this.getState() };
  }

  clear() {
    return this.setState({ m: 0, h: 0, t: 0, o: 0 });
  }

  addTile(col, amount = 1) {
    if (!FUSION_COLUMNS.includes(col)) {
      return { ok: false, col, added: 0, state: this.getState() };
    }
    const step = Math.max(0, Math.floor(Number(amount) || 0));
    const prev = this.counts[col];
    this.counts[col] = clampInt(prev + step, 0, this.limits[col]);
    const added = this.counts[col] - prev;
    return { ok: added > 0, col, added, state: this.getState() };
  }

  removeTile(col, amount = 1) {
    if (!FUSION_COLUMNS.includes(col)) {
      return { ok: false, col, removed: 0, state: this.getState() };
    }
    const step = Math.max(0, Math.floor(Number(amount) || 0));
    const prev = this.counts[col];
    this.counts[col] = clampInt(prev - step, 0, this.limits[col]);
    const removed = prev - this.counts[col];
    return { ok: removed > 0, col, removed, state: this.getState() };
  }

  fuse(fromCol) {
    if (!this.canFuse(fromCol)) {
      return { ok: false, from: fromCol, to: FUSE_NEXT[fromCol] || null, state: this.getState() };
    }
    const toCol = FUSE_NEXT[fromCol];
    this.counts[fromCol] -= 10;
    this.counts[toCol] += 1;
    return { ok: true, from: fromCol, to: toCol, state: this.getState() };
  }

  explode(fromCol) {
    if (!this.canExplode(fromCol)) {
      return { ok: false, from: fromCol, to: EXPLODE_PREV[fromCol] || null, state: this.getState() };
    }
    const toCol = EXPLODE_PREV[fromCol];
    this.counts[fromCol] -= 1;
    this.counts[toCol] += 10;
    return { ok: true, from: fromCol, to: toCol, state: this.getState() };
  }

  setShowSymbols(flag) {
    this.showSymbols = Boolean(flag);
    return this.getState();
  }

  setMode(mode) {
    this.mode = normalizeMode(mode);
    return this.getState();
  }

  setOptions(partial = {}) {
    if (partial.mode !== undefined) this.mode = normalizeMode(partial.mode);
    if (partial.showSymbols !== undefined) this.showSymbols = Boolean(partial.showSymbols);
    if (partial.showHundreds !== undefined) this.showHundreds = Boolean(partial.showHundreds);
    if (partial.showThousands !== undefined) this.showThousands = Boolean(partial.showThousands);
    if (partial.allowThousands !== undefined) {
      this.allowThousands = Boolean(partial.allowThousands);
    } else if (partial.showThousands) {
      this.allowThousands = true;
    }
    if (partial.limits !== undefined || partial.showThousands !== undefined || partial.allowThousands !== undefined) {
      this.limits = buildLimits({
        showThousands: this.showThousands,
        allowThousands: this.allowThousands,
        limits: partial.limits,
      });
      for (const col of FUSION_COLUMNS) {
        this.counts[col] = clampInt(this.counts[col], 0, this.limits[col]);
      }
    }
    return this.getState();
  }
}

export class FusionEngine {
  constructor(container, opts = {}) {
    this.container = container || null;
    this.model = new FusionModel(opts);
    this.showPlusFive = opts.showPlusFive !== false;
    this.enableSound = opts.enableSound !== false;
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    this.onFuse = typeof opts.onFuse === 'function' ? opts.onFuse : null;
    this.onExplode = typeof opts.onExplode === 'function' ? opts.onExplode : null;
    this._activeDragCleanup = null;
    this._destroyed = false;

    if (this.container) {
      this.render();
    }
  }

  _clearActiveDrag() {
    if (this._activeDragCleanup) {
      this._activeDragCleanup();
      this._activeDragCleanup = null;
    }
  }

  getState() {
    return this.model.getState();
  }

  setState(next, { silent = false } = {}) {
    if (this._destroyed) return this.getState();
    const res = this.model.setState(next);
    this.render();
    if (!silent && this.onChange) {
      this.onChange(res.state, { type: 'set', changed: res.changed });
    }
    return res.state;
  }

  clear({ silent = false } = {}) {
    if (this._destroyed) return this.getState();
    const res = this.model.clear();
    this.render();
    if (!silent && this.onChange) {
      this.onChange(res.state, { type: 'clear', changed: res.changed });
    }
    return res.state;
  }

  setShowSymbols(flag) {
    if (this._destroyed) return this.getState();
    const st = this.model.setShowSymbols(flag);
    this.render();
    return st;
  }

  setOptions(partial = {}) {
    if (this._destroyed) return this.getState();
    if (partial.showPlusFive !== undefined) this.showPlusFive = Boolean(partial.showPlusFive);
    if (partial.enableSound !== undefined) this.enableSound = Boolean(partial.enableSound);
    if (partial.onChange !== undefined) this.onChange = typeof partial.onChange === 'function' ? partial.onChange : null;
    if (partial.onFuse !== undefined) this.onFuse = typeof partial.onFuse === 'function' ? partial.onFuse : null;
    if (partial.onExplode !== undefined) this.onExplode = typeof partial.onExplode === 'function' ? partial.onExplode : null;
    const st = this.model.setOptions(partial);
    this.render();
    return st;
  }

  addTile(col, amount = 1) {
    if (this._destroyed) return { ok: false, state: this.getState() };
    const res = this.model.addTile(col, amount);
    if (this.enableSound) sfxStep();
    this.render();
    if (this.onChange) {
      this.onChange(res.state, { type: 'add', col, amount, added: res.added });
    }
    return res;
  }

  removeTile(col, amount = 1) {
    if (this._destroyed) return { ok: false, state: this.getState() };
    const res = this.model.removeTile(col, amount);
    if (this.enableSound) sfxStep();
    this.render();
    if (this.onChange) {
      this.onChange(res.state, { type: 'remove', col, amount, removed: res.removed });
    }
    return res;
  }

  fuse(fromCol) {
    if (this._destroyed) return { ok: false, state: this.getState() };
    const res = this.model.fuse(fromCol);
    if (!res.ok) return res;
    if (this.enableSound) sfxMagnet();
    this.render();
    const targetEl = this.container?.querySelector?.(`[data-box="${res.to}"]`) || null;
    const payload = {
      from: res.from,
      to: res.to,
      state: res.state,
      targetEl,
      particleColor: COL_META[res.to]?.particleColor || '#38bdf8',
    };
    if (this.onFuse) this.onFuse(payload);
    if (this.onChange) this.onChange(res.state, { type: 'fuse', from: res.from, to: res.to });
    return res;
  }

  explode(fromCol) {
    if (this._destroyed) return { ok: false, state: this.getState() };
    const res = this.model.explode(fromCol);
    if (!res.ok) return res;
    if (this.enableSound) sfxSlice();
    this.render();
    const targetEl = this.container?.querySelector?.(`[data-box="${res.to}"]`) || null;
    const payload = {
      from: res.from,
      to: res.to,
      state: res.state,
      targetEl,
      particleColor: COL_META[res.to]?.particleColor || '#fb923c',
    };
    if (this.onExplode) this.onExplode(payload);
    if (this.onChange) this.onChange(res.state, { type: 'explode', from: res.from, to: res.to });
    return res;
  }

  render() {
    if (this._destroyed || !this.container) return;
    this._clearActiveDrag();

    const st = this.model.getState();
    const sym = st.showSymbols;
    const showM = st.showThousands;
    const showH = st.showHundreds;

    const visibleCols = [];
    if (showM) visibleCols.push('m');
    if (showH) visibleCols.push('h');
    visibleCols.push('t', 'o');

    const trayButtons = [];
    if (showM) {
      trayButtons.push(`<button type="button" class="mt-tile-src ${COL_META.m.srcClass}" data-add="m">${sym ? COL_META.m.addLabel : COL_META.m.addLabelNoSym}</button>`);
    }
    if (showH) {
      trayButtons.push(`<button type="button" class="mt-tile-src ${COL_META.h.srcClass}" data-add="h">${sym ? COL_META.h.addLabel : COL_META.h.addLabelNoSym}</button>`);
    }
    trayButtons.push(`<button type="button" class="mt-tile-src ${COL_META.t.srcClass}" data-add="t">${sym ? COL_META.t.addLabel : COL_META.t.addLabelNoSym}</button>`);
    trayButtons.push(`<button type="button" class="mt-tile-src ${COL_META.o.srcClass}" data-add="o">${sym ? COL_META.o.addLabel : COL_META.o.addLabelNoSym}</button>`);
    if (this.showPlusFive) {
      trayButtons.push(`<button type="button" class="mt-tile-src unit5" data-add="o" data-amt="5">${sym ? '+5 Unidades' : '+ varias fichas'}</button>`);
    }

    const boxesHtml = visibleCols.map(col => {
      const meta = COL_META[col];
      const count = st[col];
      const tileText = sym ? String(meta.value) : '';
      const tilesHtml = Array.from({ length: count }, () =>
        `<button type="button" class="${meta.tileClass}" data-rem="${col}" title="Clic para quitar" aria-label="Quitar ${meta.name}">${tileText}</button>`
      ).join('');

      const canFuseHere = st.canFuse[col];
      const canExplodeHere = st.canExplode[col];

      let actionsHtml = '';
      if (col === 'o') {
        actionsHtml = canFuseHere
          ? `<button type="button" class="mt-magnet-btn" data-canje="o">${sym ? meta.fuseBtn : meta.fuseBtnNoSym}</button>`
          : '';
      } else if (col === 'h' && !showM && !st.allowThousands) {
        actionsHtml = canExplodeHere
          ? `<button type="button" class="mt-break-btn" data-break="h">${sym ? meta.explodeBtn : meta.explodeBtnNoSym}</button>`
          : '';
      } else {
        const inner = [
          canFuseHere ? `<button type="button" class="mt-magnet-btn" data-canje="${col}">${sym ? meta.fuseBtn : meta.fuseBtnNoSym}</button>` : '',
          canExplodeHere ? `<button type="button" class="mt-break-btn" data-break="${col}">${sym ? meta.explodeBtn : meta.explodeBtnNoSym}</button>` : '',
        ].filter(Boolean).join('');
        actionsHtml = inner ? `<div class="mt-box-actions">${inner}</div>` : '';
      }

      return `
        <div class="mt-pv-drop" data-box="${col}">
          <div class="mt-pv-drop-top">
            <span>${sym ? meta.name : ''}</span>
            <strong class="mt-tabular">${sym ? count : ''}</strong>
          </div>
          <div class="mt-pv-grid">${tilesHtml}</div>
          ${actionsHtml}
        </div>
      `;
    }).join('');

    this.container.innerHTML = `
      <div class="mt-fusion-root ${sym ? '' : 'mt-pv-nosym'}" data-fusion-mode="${st.mode}">
        <div class="mt-pv-tray">${trayButtons.join('')}</div>
        <div class="mt-pv-boxes">${boxesHtml}</div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    if (!this.container) return;

    // Pointer Events unificados (táctil + mouse) y activación por teclado (Enter/Espacio)
    this.container.querySelectorAll('[data-add]').forEach(btn => {
      const kind = btn.dataset.add;
      const amt = Number(btn.dataset.amt || 1);

      btn.addEventListener('click', e => {
        if (e.detail === 0) this.addTile(kind, amt);
      });

      btn.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        this._clearActiveDrag();

        const startX = e.clientX;
        const startY = e.clientY;
        const pointerId = e.pointerId;
        let moved = false;
        let ghost = null;
        let hoveredBox = null;
        try { btn.setPointerCapture?.(pointerId); } catch (_) {}

        const clearOver = () => {
          if (hoveredBox) {
            hoveredBox.classList.remove('over');
            hoveredBox = null;
          }
        };

        const cleanup = () => {
          clearOver();
          try {
            if (btn.hasPointerCapture?.(pointerId)) btn.releasePointerCapture(pointerId);
          } catch (_) {}
          if (ghost && ghost.parentNode) ghost.remove();
          ghost = null;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          this._activeDragCleanup = null;
        };

        const onMove = ev => {
          if (ev.pointerId !== pointerId) return;
          const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
          if (!moved && dist >= 8) {
            moved = true;
            ghost = document.createElement('div');
            ghost.className = `mt-drag-ghost ${kind}`;
            ghost.textContent = btn.textContent;
            document.body.appendChild(ghost);
          }
          if (moved && ghost) {
            ghost.style.left = `${ev.clientX}px`;
            ghost.style.top = `${ev.clientY}px`;
            const targetBox = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.mt-pv-drop') || null;
            if (targetBox !== hoveredBox) {
              clearOver();
              hoveredBox = targetBox;
              if (hoveredBox) hoveredBox.classList.add('over');
            }
          }
        };

        const onUp = ev => {
          if (ev.pointerId !== pointerId) return;
          const dropBox = moved
            ? document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.mt-pv-drop')
            : null;
          cleanup();
          if (!moved) {
            this.addTile(kind, amt);
          } else if (dropBox) {
            this.addTile(kind, amt);
          }
        };

        const onCancel = ev => {
          if (ev.pointerId !== pointerId) return;
          cleanup();
        };

        this._activeDragCleanup = cleanup;
        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      });
    });

    this.container.querySelectorAll('[data-rem]').forEach(b => {
      b.addEventListener('click', () => this.removeTile(b.dataset.rem));
    });
    this.container.querySelectorAll('[data-canje]').forEach(b => {
      b.addEventListener('click', () => this.fuse(b.dataset.canje));
    });
    this.container.querySelectorAll('[data-break]').forEach(b => {
      b.addEventListener('click', () => this.explode(b.dataset.break));
    });
  }

  destroy() {
    if (this._destroyed) return;
    this._clearActiveDrag();
    this._destroyed = true;
    this.onChange = null;
    this.onFuse = null;
    this.onExplode = null;
    if (this.container) {
      this.container.innerHTML = '';
      this.container = null;
    }
  }
}

export function createFusionEngine(container, opts = {}) {
  return new FusionEngine(container, opts);
}
