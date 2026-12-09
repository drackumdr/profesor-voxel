// Ciclo Pedagógico: Mostrar -> Juntos -> Solo -> Reto
// + Tablero Vertical Interactivo con Llevadas y Préstamos Manipulables (2D y 3D)

import { getSkillById, BRANCH_MAP } from './skills.js';
import { engine } from './engine.js';
import { mountFivePhaseCycle } from './cycle-template.js';
import { getFivePhaseConfig } from './cycle-configs.js';
import { pickPhrase } from './phrases.js';
import {
  renderTutorAvatar,
  speakText,
  stopSpeech,
  sfxSuccess,
  sfxStep,
  sfxNeutral,
  sfxLevelUp,
  spawnParticles,
} from './feedback.js';

export const COL_NAMES = ['U', 'D', 'C', 'M', 'DM'];
export const COL_FULL = ['Unidades', 'Decenas', 'Centenas', 'Millares', 'Decenas de millar'];

// ============================================================
// WORKPAD INTERACTIVO PARA OPERACIONES VERTICALES (+, −, ×)
// Permite escribir columna por columna (U → D → C → M) y anotar
// físicamente "Llevo 1 → Decenas" o "Pedir 1 prestado a Decenas".
// ============================================================

export function createVerticalWorkpad(prob) {
  const aStr = String(prob.a);
  const bStr = String(prob.b);
  const ansStr = String(prob.answer);
  const W = Math.max(2, aStr.length, bStr.length, ansStr.length);
  const rawTop = aStr.split('').reverse().map(Number);
  const rawBot = bStr.split('').reverse().map(Number);
  const isSub = prob.op === '−';
  const isMul = prob.op === '×';

  const pad = {
    prob,
    W,
    isSub,
    isMul,
    rawTop,
    rawBot,
    activeCol: 0, // Empieza en Unidades (derecha)
    digits: {},   // { [col]: '0'..'9' }
    carries: {},  // { [destCol]: number } (para + y ×)
    borrows: {},  // { [donorCol]: true } (para −: donorCol presta 1 a donorCol - 1)
    freshMarkCol: null,

    selectCol(col) {
      if (col >= 0 && col < W) {
        this.activeCol = col;
      }
    },

    getEffectiveTop(col) {
      const base = this.rawTop[col] || 0;
      if (!this.isSub) return base;
      const lent = this.borrows[col] ? 1 : 0;
      const got = this.borrows[col + 1] ? 10 : 0;
      return base - lent + got;
    },

    inputDigit(dChar) {
      if (!/^[0-9]$/.test(dChar)) return;
      this.digits[this.activeCol] = dChar;
      if (this.activeCol + 1 < this.W) {
        this.activeCol += 1;
      }
    },

    backspace() {
      if (this.digits[this.activeCol] !== undefined) {
        delete this.digits[this.activeCol];
      } else if (this.activeCol > 0) {
        this.activeCol -= 1;
        delete this.digits[this.activeCol];
      }
    },

    toggleCarry(destCol, explicitVal = null) {
      if (destCol < 1 || destCol >= this.W || this.isSub) return null;
      const cur = this.carries[destCol] || 0;
      let next;
      if (explicitVal !== null) {
        next = explicitVal;
      } else if (this.isMul) {
        next = (cur + 1) % 9; // 0 → 1 → ... → 8 → 0
      } else {
        next = cur === 0 ? 1 : 0; // Suma: toggle rápido 0 ↔ +1
      }
      this.carries[destCol] = next;
      this.freshMarkCol = next > 0 ? destCol : null;
      const colName = COL_FULL[destCol] || 'la siguiente columna';
      const message = next > 0
        ? `¡Llevo ${next}! Se pasa a la columna de ${colName}.`
        : `Quitaste la llevada de ${colName}.`;
      return { destCol, val: next, colName, message };
    },

    clearCarry(destCol) {
      if (destCol < 1 || destCol >= this.W) return null;
      this.carries[destCol] = 0;
      this.freshMarkCol = null;
      return { destCol, val: 0, message: `Llevada de ${COL_FULL[destCol] || ''} borrada.` };
    },

    toggleBorrow(donorCol) {
      if (!this.isSub || donorCol < 1 || donorCol >= this.W) return null;
      const recvCol = donorCol - 1;
      const donorName = COL_FULL[donorCol] || 'la izquierda';
      const recvName = COL_FULL[recvCol] || 'la columna';

      if (this.borrows[donorCol]) {
        delete this.borrows[donorCol];
        this.freshMarkCol = null;
        return {
          active: false,
          donorCol,
          recvCol,
          message: `Devolviste el préstamo a ${donorName}.`,
        };
      }

      // Si el donante tiene 0 y aún no recibió préstamo, hacer préstamo en cadena desde la columna siguiente
      let cascaded = false;
      if (this.getEffectiveTop(donorCol) <= 0 && donorCol + 1 < this.W && !this.borrows[donorCol + 1]) {
        if (this.getEffectiveTop(donorCol + 1) > 0) {
          this.borrows[donorCol + 1] = true;
          cascaded = true;
        }
      }

      if (this.getEffectiveTop(donorCol) <= 0) {
        const hasHigher = donorCol + 1 < this.W && (this.rawTop[donorCol + 1] || 0) > 0;
        return {
          active: false,
          donorCol,
          recvCol,
          blocked: true,
          message: hasHigher
            ? `${donorName} está en 0. Pide primero prestado a ${COL_FULL[donorCol + 1]}.`
            : `No hay nada en ${donorName} para pedir prestado; puedes restar directo.`,
        };
      }

      this.borrows[donorCol] = true;
      this.freshMarkCol = recvCol;
      const effDonor = this.getEffectiveTop(donorCol);
      const effRecv = this.getEffectiveTop(recvCol);
      const message = cascaded
        ? `Como ${donorName} tenía 0, pedimos 1 a ${COL_FULL[donorCol + 1]}: ${donorName} queda en ${effDonor} y ${recvName} sube a ${effRecv}.`
        : `Pido 1 prestado a ${donorName}: baja a ${effDonor} y ${recvName} sube a ${effRecv}.`;

      return { active: true, donorCol, recvCol, effDonor, effRecv, message };
    },

    getMissingCol() {
      let highest = -1;
      for (let c = this.W - 1; c >= 0; c--) {
        if (this.digits[c] !== undefined) { highest = c; break; }
      }
      if (highest < 0) return null;
      for (let c = 0; c < highest; c++) {
        if (this.digits[c] === undefined) return c;
      }
      return null;
    },

    getAnswerString() {
      let hasAny = false;
      let str = '';
      for (let c = this.W - 1; c >= 0; c--) {
        if (this.digits[c] !== undefined) {
          hasAny = true;
          str += this.digits[c];
        } else if (hasAny) {
          str += '0';
        }
      }
      return hasAny ? str : '';
    },

    getDisplayText() {
      let hasAny = false;
      const parts = [];
      for (let c = this.W - 1; c >= 0; c--) {
        if (this.digits[c] !== undefined) {
          hasAny = true;
          parts.push(this.digits[c]);
        } else {
          parts.push(c === this.activeCol ? '?' : '·');
        }
      }
      return hasAny ? parts.join(' ') : '?';
    },

    reset() {
      this.activeCol = 0;
      this.digits = {};
      this.carries = {};
      this.borrows = {};
      this.freshMarkCol = null;
    },
  };

  return pad;
}

export function diagnoseVerticalMistake(prob, givenNum) {
  if (!prob?.vertical || Number.isNaN(givenNum)) return null;
  const diff = Math.abs(givenNum - prob.answer);
  if (prob.op === '+' && (diff === 10 || diff === 100 || diff === 110 || diff === 1000)) {
    return '¡Casi! Revisa la llevada: toca «⬆️ Llevo 1» para subir el 1 a la siguiente columna y sumarlo.';
  }
  if (prob.op === '−' && (diff === 10 || diff === 100 || diff === 110)) {
    return '¡Casi! Recuerda pedir prestado con «⬅️ Pedir 1 prestado» para restar 1 a la columna que presta.';
  }
  if (prob.op === '×' && diff > 0 && diff % 10 === 0) {
    return '¡Casi! Revisa la llevada que anotaste arriba de las Decenas o Centenas antes de sumar.';
  }
  return null;
}

export function bindVerticalWorkpadEvents(rootEl, workpad, handlers = {}) {
  if (!rootEl || !workpad) return;
  const { onChange, onCarryAction, onBorrowAction } = handlers;

  rootEl.querySelectorAll('[data-select-col]').forEach((el) => {
    el.addEventListener('click', () => {
      const col = Number(el.dataset.selectCol);
      workpad.selectCol(col);
      sfxStep();
      onChange?.();
    });
  });

  rootEl.querySelectorAll('[data-ans-col]').forEach((el) => {
    el.addEventListener('click', () => {
      const col = Number(el.dataset.ansCol);
      workpad.selectCol(col);
      sfxStep();
      onChange?.();
    });
  });

  rootEl.querySelectorAll('[data-carry-col]').forEach((el) => {
    el.addEventListener('click', () => {
      const destCol = Number(el.dataset.carryCol);
      const res = workpad.toggleCarry(destCol);
      if (res) {
        if (onCarryAction) onCarryAction(res);
        else {
          sfxStep();
          onChange?.();
        }
      }
    });
  });

  rootEl.querySelectorAll('[data-carry-clear]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const destCol = Number(el.dataset.carryClear);
      const res = workpad.clearCarry(destCol);
      if (res) {
        sfxStep();
        if (onCarryAction) onCarryAction(res);
        else onChange?.();
      }
    });
  });

  rootEl.querySelectorAll('[data-borrow-col]').forEach((el) => {
    el.addEventListener('click', () => {
      const donorCol = Number(el.dataset.borrowCol);
      const res = workpad.toggleBorrow(donorCol);
      if (res) {
        if (onBorrowAction) onBorrowAction(res);
        else {
          sfxStep();
          onChange?.();
        }
      }
    });
  });
}

export function renderVisualBoard(prob, stepIndex = 0, options = {}) {
  const {
    interactiveCol = null,
    userDigits = {},
    showFinal = false,
    animateCarry = false,
    workpad = null,
    promptCarryCol = null,
    promptBorrowCol = null,
    lockColumns = false,
  } = options;

  // 1. Operaciones verticales (Suma, Resta, Multiplicación)
  if (prob.vertical) {
    const aStr = String(prob.a);
    const bStr = String(prob.b);
    const ansStr = String(prob.answer);
    const W = workpad ? workpad.W : Math.max(2, aStr.length, bStr.length, ansStr.length);
    const topDigs = aStr.padStart(W, ' ').split('');
    const botDigs = bStr.padStart(W, ' ').split('');
    const isSub = prob.op === '−';
    const isMul = prob.op === '×';

    const step = prob.steps[Math.min(stepIndex, prob.steps.length - 1)] || {};
    const activeCol = showFinal
      ? null
      : (interactiveCol !== null ? interactiveCol : (workpad ? workpad.activeCol : step.col));

    // Marcas automáticas en modo Mostrar / Review (sin workpad)
    const autoMarks = {};
    const autoBorrows = {};
    if (!workpad && !options.hideMarks) {
      for (let s = 0; s <= Math.min(stepIndex, prob.steps.length - 1); s++) {
        const st = prob.steps[s];
        if (st.carryOut) {
          autoMarks[st.col + 1] = { txt: `+${st.carryOut}`, kind: 'carry', fresh: s === stepIndex };
        }
        if (st.borrowOut) {
          autoBorrows[st.col + 1] = true;
          autoMarks[st.col + 1] = { txt: '−1', kind: 'borrow', fresh: s === stepIndex };
          autoMarks[st.col] = { txt: '+10', kind: 'borrow-plus', fresh: s === stepIndex };
        }
      }
    }

    const resArr = showFinal
      ? ansStr.split('').reverse().map(Number)
      : (options.overrideRes || step.res || []);

    let headerRow = '<div></div>';
    let markRow = '<div></div>';
    let topRow = '<div></div>';
    let botRow = `<div class="mt-vop">${prob.op}</div>`;
    let ansRow = '<div></div>';

    for (let j = 0; j < W; j++) {
      const col = W - 1 - j;
      const isAct = activeCol === col;
      const rawTopChar = topDigs[j].trim();
      const rawTopNum = rawTopChar === '' ? 0 : Number(rawTopChar);

      // Fila 1: Etiqueta de columna (U, D, C, M)
      if (workpad && !lockColumns) {
        headerRow += `<button type="button" class="mt-vcol-lbl clickable ${isAct ? 'active' : ''}" data-select-col="${col}" title="Ir a ${COL_FULL[col] || ''}">${COL_NAMES[col] || ''}</button>`;
      } else {
        headerRow += `<div class="mt-vcol-lbl ${isAct ? 'active' : ''}">${COL_NAMES[col] || ''}</div>`;
      }

      // Fila 2: Casilla de llevada (+1, +2...) o préstamo (−1 / +10)
      if (workpad) {
        if (!isSub) {
          if (col >= 1) {
            const cVal = workpad.carries[col] || 0;
            const isFresh = workpad.freshMarkCol === col && cVal > 0;
            const isPrompted = promptCarryCol === col;
            markRow += `
              <button type="button"
                class="mt-vmark-btn ${cVal > 0 ? 'carry filled' : 'empty'} ${isFresh ? 'jump' : ''} ${isPrompted ? 'pulse-guide' : ''}"
                data-carry-col="${col}"
                title="${cVal > 0 ? `Llevo ${cVal} en ${COL_FULL[col]}` : `Anotar llevada en ${COL_FULL[col]}`}">
                ${cVal > 0 ? `+${cVal}` : '+'}
              </button>`;
          } else {
            markRow += `<div class="mt-vmark"></div>`;
          }
        } else {
          // Resta interactiva: muestra +10 si recibió préstamo, y botón −1 en columnas donantes
          const gotTen = Boolean(workpad.borrows[col + 1]);
          const lentOne = Boolean(workpad.borrows[col]);
          const isFresh = workpad.freshMarkCol === col && gotTen;
          const isPrompted = promptBorrowCol === col;
          if (col >= 1) {
            const label = lentOne ? (gotTen ? '−1/+10' : '−1') : (gotTen ? '+10' : '−1');
            markRow += `
              <button type="button"
                class="mt-vmark-btn borrow-btn ${lentOne ? 'borrow filled' : gotTen ? 'borrow-plus filled' : 'empty'} ${isFresh ? 'jump' : ''} ${isPrompted ? 'pulse-guide' : ''}"
                data-borrow-col="${col}"
                title="Pedir 1 prestado a ${COL_FULL[col]}">
                ${label}
              </button>`;
          } else {
            markRow += `<div class="mt-vmark ${gotTen ? 'borrow-plus' : ''} ${isFresh ? 'jump' : ''}">${gotTen ? '+10' : ''}</div>`;
          }
        }
      } else {
        const mk = autoMarks[col];
        markRow += `<div class="mt-vmark ${mk ? mk.kind : ''} ${mk && mk.fresh && animateCarry ? 'jump' : ''}">${mk ? mk.txt : ''}</div>`;
      }

      // Fila 3: Dígito superior (con tachado visual en resta cuando prestó 1, y valor aumentado si recibió +10)
      let topCellContent = rawTopChar;
      if (isSub && rawTopChar !== '') {
        const lent = workpad ? Boolean(workpad.borrows[col]) : Boolean(autoBorrows[col]);
        const got = workpad ? Boolean(workpad.borrows[col + 1]) : Boolean(autoBorrows[col + 1]);
        if (lent || got) {
          const eff = rawTopNum - (lent ? 1 : 0) + (got ? 10 : 0);
          topCellContent = `<span class="mt-top-stack"><span class="mt-struck">${rawTopChar}</span><span class="mt-newtop ${got ? 'boost' : ''}">${eff}</span></span>`;
        }
      }
      topRow += `<div class="mt-vcell ${isAct ? 'active' : ''}">${topCellContent}</div>`;

      // Fila 4: Dígito inferior
      botRow += `<div class="mt-vcell ${isAct ? 'active' : ''}">${botDigs[j].trim()}</div>`;

      // Fila 5: Dígito de resultado (interactivo en workpad/guided)
      let cellTxt = '';
      let cls = 'mt-vcell ans';
      if (workpad) {
        const hasUser = workpad.digits[col] !== undefined;
        if (hasUser) {
          cellTxt = workpad.digits[col];
        } else if (isAct && !showFinal) {
          cellTxt = '?';
        }
        if (isAct && !showFinal) cls += ' target active';
        if (lockColumns) {
          ansRow += `<div class="${cls}">${cellTxt}</div>`;
        } else {
          ansRow += `<button type="button" class="${cls} clickable" data-ans-col="${col}" title="Escribir en ${COL_FULL[col] || ''}">${cellTxt}</button>`;
        }
      } else {
        if (interactiveCol !== null && col === interactiveCol) {
          cellTxt = userDigits[col] !== undefined ? userDigits[col] : '?';
          cls += ' target active';
        } else if (resArr[col] !== undefined) {
          cellTxt = resArr[col];
          if (isAct) cls += ' active';
        }
        ansRow += `<div class="${cls}">${cellTxt}</div>`;
      }
    }

    // Barra táctil contextual de Llevada / Préstamo debajo del tablero cuando hay workpad activo
    let actionBarHtml = '';
    if (workpad && !showFinal) {
      const targetCol = promptCarryCol !== null
        ? promptCarryCol
        : promptBorrowCol !== null
        ? promptBorrowCol
        : (activeCol !== null && activeCol + 1 < W ? activeCol + 1 : null);

      if (targetCol !== null && targetCol >= 1 && targetCol < W) {
        const destName = COL_FULL[targetCol] || 'siguiente';
        if (!isSub) {
          const curCarry = workpad.carries[targetCol] || 0;
          const isPulse = promptCarryCol === targetCol;
          const btnText = isMul
            ? (curCarry > 0 ? `⬆️ Llevo ${curCarry} → ${destName} (+1)` : `⬆️ Llevo 1 → pasa a ${destName}`)
            : (curCarry > 0 ? `✓ Llevo ${curCarry} en ${destName} (quitar)` : `⬆️ Llevo 1 → pasa a ${destName}`);
          actionBarHtml = `
            <div class="mt-vpad-actions">
              <button type="button" class="mt-carry-cta ${curCarry > 0 ? 'on' : ''} ${isPulse ? 'pulse-guide' : ''}" data-carry-col="${targetCol}">
                ${btnText}
              </button>
              ${isMul && curCarry > 0 ? `<button type="button" class="mt-carry-reset" data-carry-clear="${targetCol}" title="Quitar llevada">✕</button>` : ''}
            </div>
          `;
        } else {
          const isBorrowed = Boolean(workpad.borrows[targetCol]);
          const isPulse = promptBorrowCol === targetCol;
          const btnText = isBorrowed
            ? `✓ Pedí 1 prestado a ${destName} (devolver)`
            : `⬅️ Pedir 1 prestado a ${destName}`;
          actionBarHtml = `
            <div class="mt-vpad-actions">
              <button type="button" class="mt-carry-cta borrow ${isBorrowed ? 'on' : ''} ${isPulse ? 'pulse-guide' : ''}" data-borrow-col="${targetCol}">
                ${btnText}
              </button>
            </div>
          `;
        }
      } else if (activeCol !== null) {
        actionBarHtml = `
          <div class="mt-vpad-hint">Columna activa: <strong>${COL_FULL[activeCol] || ''}</strong> · Toca cualquier casilla de arriba para anotar llevadas</div>
        `;
      }
    }

    return `
      <div class="mt-vboard-wrap">
        <div class="mt-vboard" style="grid-template-columns: 34px repeat(${W}, 54px)">
          ${headerRow}
          ${markRow}
          ${topRow}
          ${botRow}
          <div class="mt-vline" style="grid-column: 1 / -1"></div>
          ${ansRow}
        </div>
        ${actionBarHtml}
      </div>
    `;
  }

  // 2. Caja de 10 (Ten-frame)
  if (prob.visual?.kind === 'tenframe') {
    const filled = prob.visual.filled;
    const showMissing = stepIndex >= 1 || showFinal;
    let cells = '';
    for (let i = 0; i < 10; i++) {
      if (i < filled) cells += `<div class="mt-tf-cell filled"></div>`;
      else cells += `<div class="mt-tf-cell ${showMissing ? 'ghost' : ''}">${showMissing ? (i - filled + 1) : ''}</div>`;
    }
    return `<div class="mt-visual-wrap"><div class="mt-big-eq">${prob.text}</div><div class="mt-tenframe">${cells}</div></div>`;
  }

  // 3. Recta numérica de saltos
  if (prob.visual?.kind === 'numberline') {
    const { start, jump, back, end, hideJump } = prob.visual;
    const mid = back ? start + jump : end;
    const reveal = stepIndex >= 1 || showFinal;
    return `
      <div class="mt-visual-wrap">
        <div class="mt-big-eq">${prob.text}</div>
        <div class="mt-nline">
          <div class="mt-nl-node"><span>${start}</span></div>
          <div class="mt-nl-arc"><span>+${hideJump && !reveal ? '?' : jump}</span></div>
          <div class="mt-nl-node ${back ? '' : 'end'}"><span>${back ? mid : end}</span></div>
          ${back ? `<div class="mt-nl-arc back"><span>−${back}</span></div><div class="mt-nl-node end"><span>${reveal ? end : '?'}</span></div>` : ''}
        </div>
      </div>
    `;
  }

  // 4. Modelo de Área (Propiedad Distributiva)
  if (prob.visual?.kind === 'area') {
    const { tens, ones, b } = prob.visual;
    const reveal = stepIndex >= 1 || showFinal;
    return `
      <div class="mt-visual-wrap">
        <div class="mt-big-eq">${prob.text}</div>
        <div class="mt-area-box">
          <div class="mt-area-side mt-tabular">${b}</div>
          <div class="mt-area-part p1">
            <span class="mt-area-top mt-tabular">${tens}</span>
            <strong class="mt-tabular">${reveal ? tens * b : `${tens}×${b}`}</strong>
          </div>
          <div class="mt-area-part p2">
            <span class="mt-area-top mt-tabular">${ones}</span>
            <strong class="mt-tabular">${reveal ? ones * b : `${ones}×${b}`}</strong>
          </div>
        </div>
      </div>
    `;
  }

  // 5. Sucesión / Patrón visual
  if (prob.visual?.kind === 'pattern') {
    const { seq, step } = prob.visual;
    const reveal = stepIndex >= 1 || showFinal;
    return `
      <div class="mt-visual-wrap">
        <div class="mt-pat-row">
          ${seq.map((n, i) => `
            <div class="mt-pat-node mt-tabular">${n}</div>
            ${i < seq.length - 1 ? `<span class="mt-pat-step">${reveal ? `+${step}` : '→'}</span>` : ''}
          `).join('')}
          <span class="mt-pat-step">${reveal ? `+${step}` : '→'}</span>
          <div class="mt-pat-node target mt-tabular">${showFinal ? prob.answer : '?'}</div>
        </div>
      </div>
    `;
  }

  // 6. Bloques agrupados
  if (prob.visual?.kind === 'blocks') {
    const [g1, g2] = prob.visual.groups;
    const renderDots = (n, cls, show) =>
      `<div class="mt-dot-group ${show ? 'lit' : ''}">${Array.from({ length: Math.min(n, 20) }, () => `<span class="mt-dot ${cls}"></span>`).join('')}</div>`;
    return `
      <div class="mt-visual-wrap">
        <div class="mt-big-eq">${prob.text}</div>
        <div class="mt-blocks-row">
          ${renderDots(g1, 'c1', stepIndex >= 0)}
          <span class="mt-plus-sep">+</span>
          ${renderDots(g2, 'c2', stepIndex >= 1 || showFinal)}
        </div>
      </div>
    `;
  }

  // 7. Valor posicional visual (M / C / D / U)
  if (prob.visual?.kind === 'pv') {
    const { m = 0, h = 0, t = 0, o = 0 } = prob.visual;
    return `
      <div class="mt-visual-wrap">
        <div class="mt-pv-cols">
          ${m ? `<div class="mt-pv-box active"><div class="mt-pv-tag">Millares (${m})</div><div class="mt-pv-items">${Array.from({ length: Math.min(m, 9) }, () => `<span class="mt-pv-cube">1000</span>`).join('')}</div></div>` : ''}
          ${h ? `<div class="mt-pv-box ${stepIndex === 0 ? 'active' : ''}"><div class="mt-pv-tag">Centenas (${h})</div><div class="mt-pv-items">${Array.from({ length: Math.min(h, 9) }, () => `<span class="mt-pv-flat">100</span>`).join('')}</div></div>` : ''}
          <div class="mt-pv-box ${stepIndex === (h ? 1 : 0) ? 'active' : ''}"><div class="mt-pv-tag">Decenas (${t})</div><div class="mt-pv-items">${Array.from({ length: Math.min(t, 12) }, () => `<span class="mt-pv-rod">10</span>`).join('')}</div></div>
          <div class="mt-pv-box ${stepIndex >= 1 ? 'active' : ''}"><div class="mt-pv-tag">Unidades (${o})</div><div class="mt-pv-items">${Array.from({ length: Math.min(o, 18) }, () => `<span class="mt-pv-unit">1</span>`).join('')}</div></div>
        </div>
      </div>
    `;
  }

  // 8. Cuadrícula de multiplicación
  if (prob.visual?.kind === 'array') {
    const rows = Math.min(prob.visual.rows, 9);
    const cols = Math.min(prob.visual.cols, 10);
    let html = `<div class="mt-array-grid" style="grid-template-columns: repeat(${cols}, 20px)">`;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = stepIndex >= 1 || r === 0 || showFinal;
        html += `<span class="mt-array-dot ${lit ? 'lit' : ''}"></span>`;
      }
    }
    html += `</div>`;
    return `<div class="mt-visual-wrap"><div class="mt-big-eq">${prob.text}</div>${html}</div>`;
  }

  // 9. División / Reparto en platos
  if (prob.visual?.kind === 'share') {
    const { groups, each } = prob.visual;
    let plates = '';
    for (let g = 0; g < groups; g++) {
      const dots = Array.from({ length: stepIndex >= 1 || showFinal ? each : 1 }, () => `<span class="mt-dot c1"></span>`).join('');
      plates += `<div class="mt-plate">${dots}</div>`;
    }
    return `<div class="mt-visual-wrap"><div class="mt-big-eq">${prob.text}</div><div class="mt-plates-row">${plates}</div></div>`;
  }

  // 10. Fracciones (pizza simple o suma en dos colores)
  if (prob.visual?.kind === 'fraction') {
    const { num, den, splitAt = null } = prob.visual;
    const slices = Array.from({ length: den }, (_, i) => {
      const a0 = (i * 2 * Math.PI) / den - Math.PI / 2;
      const a1 = ((i + 1) * 2 * Math.PI) / den - Math.PI / 2;
      const x1 = 60 + 52 * Math.cos(a0), y1 = 60 + 52 * Math.sin(a0);
      const x2 = 60 + 52 * Math.cos(a1), y2 = 60 + 52 * Math.sin(a1);
      const large = a1 - a0 > Math.PI ? 1 : 0;
      let fill = '#1e293b';
      if (i < num) fill = splitAt !== null && i >= splitAt ? '#38bdf8' : '#f472b6';
      return `<path d="M60,60 L${x1.toFixed(1)},${y1.toFixed(1)} A52,52 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${fill}" stroke="#0f172a" stroke-width="2.4"/>`;
    }).join('');
    return `<div class="mt-visual-wrap"><div class="mt-big-eq">${prob.text}</div><svg viewBox="0 0 120 120" width="126" height="126" class="mt-pizza-svg">${slices}</svg></div>`;
  }

  if (prob.visual?.kind === 'fraction_eq') {
    const { n, d, newN, newD } = prob.visual;
    const bar = (filled, total, cls) =>
      `<div class="mt-fbar">${Array.from({ length: total }, (_, i) => `<div class="mt-fseg ${i < filled ? cls : ''}"></div>`).join('')}</div>`;
    return `<div class="mt-visual-wrap"><div class="mt-big-eq">${prob.text}</div>${bar(n, d, 'on1')}${bar(stepIndex >= 1 || showFinal ? newN : 0, newD, 'on2')}</div>`;
  }

  // 11. Cartas binarias (4 o 5 bits)
  if (prob.visual?.kind === 'binary') {
    const { bits, weights } = prob.visual;
    const cards = weights.map((w, i) => {
      const on = bits[i] === '1';
      return `<div class="mt-bin-card ${on ? 'on' : ''}">
        <span class="mt-bin-bit">${bits[i]}</span>
        <span class="mt-bin-w">${w}</span>
      </div>`;
    }).join('');
    return `<div class="mt-visual-wrap"><div class="mt-bin-row">${cards}</div></div>`;
  }

  return `<div class="mt-visual-wrap"><div class="mt-big-eq">${prob.text}</div></div>`;
}

export function mountLearningCycle(container, skillId, callbacks = {}) {
  const fivePhaseConfig = getFivePhaseConfig(skillId);
  if (fivePhaseConfig) {
    return mountFivePhaseCycle(container, fivePhaseConfig, callbacks);
  }
  const { onLaunchChallenge, onSelectSkill, onSessionTick, onBack } = callbacks;
  const skill = getSkillById(skillId);
  const branch = BRANCH_MAP[skill.branch];
  const st = engine.getSkillState(skill.id);

  let phase = !st.phaseDone.show ? 'show' : !st.phaseDone.guided ? 'guided' : 'solo';
  let prob = engine.generateProblem(skill.id);
  let workpad = prob.vertical ? createVerticalWorkpad(prob) : null;
  let stepIdx = 0;
  let guidedColIdx = 0;
  let awaitingCarryCol = null;  // En Juntos: el niño debe pulsar "Llevo 1 → Decenas"
  let awaitingBorrowCol = null; // En Juntos: el niño debe pulsar "Pedir 1 prestado a Decenas"
  let soloCount = 0;
  const SOLO_TARGET = 3;
  let hintLevel = 0;
  let inputVal = '';
  let probStartTime = performance.now();
  let mood = 'animado';
  let tutorMsg = '';
  let banner = null;
  let autoPlayTimer = null;

  function clearAuto() {
    if (autoPlayTimer) {
      clearTimeout(autoPlayTimer);
      autoPlayTimer = null;
    }
  }

  function say(text) {
    tutorMsg = text;
    speakText(text, engine.state.voiceEnabled);
  }

  function prepareGuidedStep() {
    awaitingCarryCol = null;
    awaitingBorrowCol = null;
    if (!prob.vertical || !workpad) return;
    const targetStep = prob.steps[guidedColIdx];
    if (!targetStep) return;
    workpad.selectCol(targetStep.col);

    // En resta guiada: si la columna necesita préstamo y el niño aún no lo pidió, pedirle que toque el botón
    if (prob.op === '−' && targetStep.borrowOut > 0 && !workpad.borrows[targetStep.col + 1]) {
      awaitingBorrowCol = targetStep.col + 1;
      const colName = COL_FULL[targetStep.col] || '';
      const donorName = COL_FULL[targetStep.col + 1] || 'la izquierda';
      const curTop = workpad.getEffectiveTop(targetStep.col);
      const bot = workpad.rawBot[targetStep.col] || 0;
      say(`En ${colName}, ${curTop} es menor que ${bot}. Toca «Pedir 1 prestado a ${donorName}» para pasar 10 aquí.`);
      return;
    }

    const colName = COL_FULL[targetStep.col] || 'Unidades';
    if (guidedColIdx === 0) {
      say(`¡Hagámoslo juntos! Empezamos por ${colName}. ¿Qué dígito va abajo?`);
    } else if (targetStep.carryIn) {
      say(`Ahora la columna de ${colName}: recuerda sumar el +${targetStep.carryIn} que subiste arriba.`);
    } else {
      say(`Ahora la columna de ${colName}. ¿Qué dígito va aquí?`);
    }
  }

  function advanceGuidedStep() {
    guidedColIdx += 1;
    awaitingCarryCol = null;
    awaitingBorrowCol = null;
    if (guidedColIdx >= prob.steps.length) {
      engine.markPhaseDone(skill.id, 'guided');
      say(`¡Genial! Completamos ${prob.text} = ${prob.answer} juntos.`);
      mood = 'celebrando';
      render();
      autoPlayTimer = setTimeout(() => setPhase('solo'), 1300);
      return;
    }
    prepareGuidedStep();
    render();
  }

  function setPhase(nextPhase) {
    clearAuto();
    stopSpeech();
    phase = nextPhase;
    prob = engine.generateProblem(skill.id);
    workpad = prob.vertical ? createVerticalWorkpad(prob) : null;
    stepIdx = 0;
    guidedColIdx = 0;
    awaitingCarryCol = null;
    awaitingBorrowCol = null;
    hintLevel = 0;
    inputVal = '';
    banner = null;
    probStartTime = performance.now();
    mood = 'animado';

    if (phase === 'show') {
      say(prob.steps[0]?.speech || `Mira cómo resolvemos ${prob.text}.`);
    } else if (phase === 'guided') {
      if (prob.vertical) {
        prepareGuidedStep();
      } else {
        say(`¡Tu turno con mi ayuda! ${prob.prompt}.`);
      }
    } else if (phase === 'solo') {
      if (prob.vertical) {
        say(
          prob.op === '−'
            ? `Ahora tú solo. Empieza por Unidades y usa «Pedir 1 prestado» cuando lo necesites.`
            : `Ahora tú solo. Empieza por Unidades y usa «Llevo 1» para subir tu llevada a Decenas o Centenas.`
        );
      } else {
        say(`Ahora tú solo. Si necesitas ayuda, toca Pista.`);
      }
    } else if (phase === 'challenge') {
      if (onLaunchChallenge) onLaunchChallenge(skill.id);
      return;
    }
    render();
  }

  function handleGuidedCarry(res) {
    const targetStep = prob.steps[guidedColIdx];
    if (!targetStep || !workpad) return;
    const expectedDest = targetStep.col + 1;
    const expectedVal = targetStep.carryOut || 0;

    if (awaitingCarryCol !== null && res.destCol === awaitingCarryCol) {
      if (res.val === expectedVal) {
        sfxSuccess();
        mood = 'feliz';
        spawnParticles(container.querySelector('.mt-vboard'), '#facc15', 12);
        say(`¡Exacto! Llevo ${expectedVal} y se pasa a la columna de ${COL_FULL[expectedDest]}.`);
        render();
        autoPlayTimer = setTimeout(() => advanceGuidedStep(), 950);
      } else {
        sfxStep();
        say(`Anotaste +${res.val}. Sigue tocando hasta poner +${expectedVal} en ${COL_FULL[expectedDest]}.`);
        render();
      }
      return;
    }

    // Si el niño se adelantó y anotó la llevada antes de escribir el dígito de la columna actual
    sfxStep();
    if (res.destCol === expectedDest && expectedVal > 0 && res.val === expectedVal) {
      mood = 'feliz';
      say(`¡Muy bien! Ya subiste +${res.val} a ${COL_FULL[expectedDest]}. Ahora escribe el dígito de ${COL_FULL[targetStep.col]}.`);
    } else {
      say(res.message);
    }
    render();
  }

  function handleGuidedBorrow(res) {
    const targetStep = prob.steps[guidedColIdx];
    if (!targetStep || !workpad) return;
    if (res.blocked) {
      sfxNeutral();
      say(res.message);
      render();
      return;
    }
    if (awaitingBorrowCol !== null && res.donorCol === awaitingBorrowCol && res.active) {
      awaitingBorrowCol = null;
      sfxSuccess();
      mood = 'feliz';
      spawnParticles(container.querySelector('.mt-vboard'), '#fb923c', 12);
      const bot = workpad.rawBot[targetStep.col] || 0;
      say(`${res.message} Ahora calcula ${res.effRecv} menos ${bot}.`);
      render();
      return;
    }
    sfxStep();
    say(res.message);
    render();
  }

  function handleGuidedDigit(digitChar) {
    if (prob.vertical && workpad) {
      const targetStep = prob.steps[guidedColIdx];
      if (!targetStep) return;

      // Si estamos esperando que pulse "Pedir prestado" o "Llevo 1", recuérdaselo suavemente
      if (awaitingBorrowCol !== null) {
        sfxNeutral();
        mood = 'pensando';
        say(`Primero toca el botón «⬅️ Pedir 1 prestado a ${COL_FULL[awaitingBorrowCol]}» arriba o abajo del tablero.`);
        render();
        return;
      }
      if (awaitingCarryCol !== null) {
        sfxNeutral();
        mood = 'pensando';
        say(`¡Ya pusiste el dígito! Ahora toca «⬆️ Llevo ${targetStep.carryOut} → pasa a ${COL_FULL[awaitingCarryCol]}».`);
        render();
        return;
      }

      const expected = String(targetStep.digit);
      if (digitChar === expected) {
        workpad.digits[targetStep.col] = expected;
        sfxSuccess();
        mood = 'feliz';
        spawnParticles(container.querySelector('.mt-vboard'), '#4ade80', 10);

        // ¿Esta columna genera llevada? Pedirle al niño que la suba físicamente
        const carryOut = targetStep.carryOut || 0;
        const destCol = targetStep.col + 1;
        if (carryOut > 0 && destCol < workpad.W) {
          if ((workpad.carries[destCol] || 0) === carryOut) {
            // Ya la había subido antes de escribir el dígito
            say(`¡Perfecto! Anotaste ${expected} y ya pasaste +${carryOut} a ${COL_FULL[destCol]}.`);
            render();
            autoPlayTimer = setTimeout(() => advanceGuidedStep(), 850);
          } else {
            awaitingCarryCol = destCol;
            say(`¡Muy bien! Escribimos ${expected}. Ahora toca «⬆️ Llevo ${carryOut} → pasa a ${COL_FULL[destCol]}» para subir la llevada.`);
            render();
          }
          return;
        }

        advanceGuidedStep();
      } else {
        sfxNeutral();
        mood = 'pensando';
        const card = container.querySelector('.mt-stage');
        if (card) { card.classList.remove('mt-shake'); void card.offsetWidth; card.classList.add('mt-shake'); }
        say(`Casi. Mira la pista: ${targetStep.short}. Intenta ese dígito.`);
        render();
      }
    } else {
      if (digitChar === 'del') {
        inputVal = inputVal.slice(0, -1);
      } else if (digitChar === 'enter') {
        const num = parseInt(inputVal, 10);
        if (num === prob.answer) {
          sfxSuccess();
          mood = 'celebrando';
          engine.markPhaseDone(skill.id, 'guided');
          spawnParticles(container.querySelector('.mt-stage'), '#4ade80', 14);
          say(`¡Lo lograste! ${prob.text} es ${prob.answer}. Ahora practica solo.`);
          render();
          autoPlayTimer = setTimeout(() => setPhase('solo'), 1100);
          return;
        } else {
          sfxNeutral();
          mood = 'pensando';
          inputVal = '';
          stepIdx = Math.min(prob.steps.length - 1, stepIdx + 1);
          say(prob.hints[Math.min(stepIdx, prob.hints.length - 1)] || 'Mira el dibujo e inténtalo otra vez.');
        }
      } else if (inputVal.length < 5) {
        inputVal += digitChar;
        sfxStep();
      }
      render();
    }
  }

  function handleSoloInput(val) {
    if (val === 'del') {
      if (prob.vertical && workpad) workpad.backspace();
      else inputVal = inputVal.slice(0, -1);
      sfxStep();
      render();
      return;
    }
    if (val === 'enter') {
      if (prob.vertical && workpad) {
        const missing = workpad.getMissingCol();
        if (missing !== null) {
          workpad.selectCol(missing);
          sfxNeutral();
          mood = 'pensando';
          say(`Te falta escribir el dígito de la columna de ${COL_FULL[missing]}.`);
          render();
          return;
        }
      }
      const rawStr = (prob.vertical && workpad) ? workpad.getAnswerString() : inputVal;
      if (!rawStr.length) return;
      const num = parseInt(rawStr, 10);
      const ms = performance.now() - probStartTime;
      const ok = num === prob.answer;
      const result = engine.recordAttempt(skill.id, { ok, ms, hints: hintLevel, mode: 'solo' });
      if (onSessionTick) onSessionTick({ ok, skillId: skill.id });

      if (ok) {
        soloCount += 1;
        sfxSuccess();
        mood = 'feliz';
        spawnParticles(container.querySelector('.mt-stage'), '#4ade80', 16);

        if (result.tierUp) {
          sfxLevelUp();
          mood = 'celebrando';
          say(`¡Subiste a Maestría ★${result.endlessTier} en ${skill.title}!`);
        }

        if (result.action === 'level_up' && result.recommendation && result.recommendation !== skill.id) {
          sfxLevelUp();
          mood = 'celebrando';
          const nextSk = getSkillById(result.recommendation);
          say(`¡Dominaste ${skill.title}! Puedes jugar el Reto o avanzar a ${nextSk.title}.`);
          banner = {
            kind: 'level_up',
            text: `Dominio al ${Math.round(result.mastery * 100)}%. ¡Listo para el minijuego o la siguiente habilidad!`,
            ctaLabel: `Jugar Reto`,
            ctaAction: () => setPhase('challenge'),
            altLabel: `Avanzar: ${nextSk.title}`,
            altAction: () => onSelectSkill && onSelectSkill(nextSk.id),
          };
          render();
          return;
        }

        if (soloCount >= SOLO_TARGET) {
          engine.markPhaseDone(skill.id, 'solo');
          say(`¡Excelente racha! Ahora aplica esto en el minijuego Reto.`);
          banner = {
            kind: 'level_up',
            text: `Completaste ${SOLO_TARGET} ejercicios solo. ¡Hora del minijuego!`,
            ctaLabel: `Jugar Reto`,
            ctaAction: () => setPhase('challenge'),
          };
          render();
          return;
        }

        say(result.fast ? pickPhrase('fastCorrect') : pickPhrase('effortCorrect'));
        prob = engine.generateProblem(skill.id);
        workpad = prob.vertical ? createVerticalWorkpad(prob) : null;
        inputVal = '';
        hintLevel = 0;
        probStartTime = performance.now();
        render();
      } else {
        sfxNeutral();
        mood = 'pensando';
        const diag = diagnoseVerticalMistake(prob, num);
        if (prob.vertical && workpad) {
          // Conserva las llevadas/préstamos que anotó, solo limpia los dígitos para corregir
          workpad.digits = {};
          workpad.activeCol = 0;
        } else {
          inputVal = '';
        }
        const stage = container.querySelector('.mt-stage');
        if (stage) { stage.classList.remove('mt-shake'); void stage.offsetWidth; stage.classList.add('mt-shake'); }

        if (result.action === 'step_back' && result.recommendation) {
          const pre = getSkillById(result.recommendation);
          say(`Tranquilo. Reforcemos primero "${pre.title}" y volverás más fuerte.`);
          banner = {
            kind: 'step_back',
            text: `Micro-evaluación: conviene reforzar el prerrequisito "${pre.title}" antes de seguir.`,
            ctaLabel: `Reforzar ${pre.title}`,
            ctaAction: () => onSelectSkill && onSelectSkill(pre.id),
            altLabel: `Ver ejemplo otra vez`,
            altAction: () => setPhase('show'),
          };
        } else {
          hintLevel = Math.min(prob.hints.length, hintLevel + 1);
          const hint = diag || prob.hints[hintLevel - 1] || 'Intenta paso a paso.';
          say(`${pickPhrase('neutralMiss')} ${hint}`);
        }
        render();
      }
      return;
    }

    if (/^[0-9]$/.test(val)) {
      if (prob.vertical && workpad) {
        workpad.inputDigit(val);
        sfxStep();
        render();
      } else if (inputVal.length < 5) {
        inputVal += val;
        sfxStep();
        render();
      }
    }
  }

  function render() {
    const curState = engine.getSkillState(skill.id);
    const pct = Math.round(curState.mastery * 100);
    const starTxt = curState.endlessTier ? ` · ★${curState.endlessTier}` : '';
    const phases = [
      { id: 'show', label: '1. Mostrar', done: curState.phaseDone.show },
      { id: 'guided', label: '2. Juntos', done: curState.phaseDone.guided },
      { id: 'solo', label: '3. Solo', done: curState.phaseDone.solo },
      { id: 'challenge', label: '4. Reto', done: curState.phaseDone.challenge },
    ];

    let visualHtml = '';
    let controlsHtml = '';

    if (phase === 'show') {
      visualHtml = renderVisualBoard(prob, stepIdx, { animateCarry: true });
      const isLast = stepIdx >= prob.steps.length - 1;
      controlsHtml = `
        <div class="mt-step-strip">
          ${prob.steps.map((s, i) => `
            <div class="mt-step-dot ${i === stepIdx ? 'active' : i < stepIdx ? 'done' : ''}">
              <span>${i + 1}</span>
              <p>${s.short}</p>
            </div>
          `).join('')}
        </div>
        <div class="mt-action-row">
          <button type="button" class="mt-btn-sec" id="mtStepPrev" ${stepIdx === 0 ? 'disabled' : ''}>Atrás</button>
          <button type="button" class="mt-btn-pri" id="mtStepNext">${isLast ? 'Hacerlo juntos' : 'Siguiente paso'}</button>
        </div>
      `;
    } else if (phase === 'guided') {
      if (prob.vertical && workpad) {
        const activeStep = prob.steps[guidedColIdx] || prob.steps[prob.steps.length - 1];
        visualHtml = renderVisualBoard(prob, Math.max(0, guidedColIdx - 1), {
          workpad,
          interactiveCol: activeStep?.col ?? null,
          promptCarryCol: awaitingCarryCol,
          promptBorrowCol: awaitingBorrowCol,
          lockColumns: true,
          animateCarry: true,
        });
        const promptLine = awaitingCarryCol !== null
          ? `Toca <strong>⬆️ Llevo ${activeStep?.carryOut || 1}</strong> para subirlo a <strong>${COL_FULL[awaitingCarryCol]}</strong>`
          : awaitingBorrowCol !== null
          ? `Toca <strong>⬅️ Pedir 1 prestado a ${COL_FULL[awaitingBorrowCol]}</strong>`
          : `Toca el dígito para la columna <strong>${COL_FULL[activeStep?.col] || 'Unidades'}</strong>`;
        controlsHtml = `
          <div class="mt-guided-prompt">${promptLine}</div>
          <div class="mt-digit-bar">
            ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button type="button" class="mt-dkey" data-d="${d}" ${awaitingCarryCol !== null || awaitingBorrowCol !== null ? 'disabled' : ''}>${d}</button>`).join('')}
          </div>
        `;
      } else {
        visualHtml = renderVisualBoard(prob, Math.min(stepIdx + 1, prob.steps.length - 1));
        controlsHtml = `
          <div class="mt-input-display">${inputVal || '?'}</div>
          <div class="mt-pad-grid">
            ${['1','2','3','4','5','6','7','8','9','del','0','enter'].map(k =>
              `<button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-k="${k}">${k === 'del' ? '⌫' : k === 'enter' ? 'Listo' : k}</button>`
            ).join('')}
          </div>
        `;
      }
    } else if (phase === 'solo') {
      visualHtml = prob.vertical && workpad
        ? renderVisualBoard(prob, 0, { workpad, animateCarry: true })
        : renderVisualBoard(prob, 0, { overrideRes: [], hideMarks: true });
      const hintsVisible = prob.hints.slice(0, hintLevel);
      const dispTxt = (prob.vertical && workpad) ? workpad.getDisplayText() : (inputVal || '?');
      controlsHtml = `
        <div class="mt-solo-meta">Ejercicio ${Math.min(soloCount + 1, SOLO_TARGET)} de ${SOLO_TARGET}${prob.vertical && workpad ? ` · Escribiendo en <strong>${COL_FULL[workpad.activeCol] || ''}</strong>` : ''}</div>
        <div class="mt-input-display">${dispTxt}</div>
        ${hintsVisible.length ? `<div class="mt-hints-box">${hintsVisible.map((h, i) => `<div><strong>Pista ${i + 1}:</strong> ${h}</div>`).join('')}</div>` : ''}
        <div class="mt-pad-grid">
          ${['1','2','3','4','5','6','7','8','9','del','0','enter'].map(k =>
            `<button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-k="${k}">${k === 'del' ? '⌫' : k === 'enter' ? 'Comprobar' : k}</button>`
          ).join('')}
        </div>
        <div class="mt-action-row" style="margin-top:10px">
          <button type="button" class="mt-btn-sec" id="mtAskHint" ${hintLevel >= prob.hints.length ? 'disabled' : ''}>Pedir pista (${hintLevel}/${prob.hints.length})</button>
          <button type="button" class="mt-btn-sec" id="mtSeeExample">Ver ejemplo</button>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="mt-cycle">
        <div class="mt-cycle-top">
          <button type="button" class="mt-btn-ghost" id="mtCycleBack">← Mapa</button>
          <div class="mt-cycle-title">
            <span style="color:${branch.color};font-weight:600">${branch.name}</span>
            <span aria-hidden="true">·</span>
            <strong>${skill.title}</strong>
            <span aria-hidden="true">·</span>
            <span class="mt-tabular">Dominio ${pct}%${starTxt}</span>
          </div>
          <div class="mt-phase-tabs" role="tablist">
            ${phases.map(p => `
              <button type="button" class="mt-phase-tab ${phase === p.id ? 'active' : ''} ${p.done ? 'done' : ''}" data-phase="${p.id}">
                ${p.label}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="mt-cycle-grid">
          <div class="mt-stage">
            <div class="mt-tutor-row">
              ${renderTutorAvatar(mood, 60)}
              <div class="mt-speech">${tutorMsg || prob.prompt}</div>
            </div>
            ${visualHtml}
            ${banner ? `
              <div class="mt-banner mt-banner-${banner.kind}">
                <p>${banner.text}</p>
                <div class="mt-banner-actions">
                  <button type="button" class="mt-btn-pri" id="mtBannerCta">${banner.ctaLabel}</button>
                  ${banner.altLabel ? `<button type="button" class="mt-btn-sec" id="mtBannerAlt">${banner.altLabel}</button>` : ''}
                </div>
              </div>
            ` : ''}
          </div>
          <div class="mt-deck">
            ${controlsHtml}
          </div>
        </div>
      </div>
    `;

    // Bind interactivo para el tablero vertical (Llevadas, Préstamos, Selección de columna)
    if (prob.vertical && workpad && (phase === 'guided' || phase === 'solo')) {
      bindVerticalWorkpadEvents(container.querySelector('.mt-stage'), workpad, {
        onChange: () => render(),
        onCarryAction: (res) => {
          if (phase === 'guided') {
            handleGuidedCarry(res);
          } else {
            sfxStep();
            if (res.val > 0) spawnParticles(container.querySelector('.mt-vboard'), '#facc15', 8);
            say(res.message);
            render();
          }
        },
        onBorrowAction: (res) => {
          if (phase === 'guided') {
            handleGuidedBorrow(res);
          } else {
            if (res.blocked) sfxNeutral();
            else {
              sfxStep();
              if (res.active) spawnParticles(container.querySelector('.mt-vboard'), '#fb923c', 8);
            }
            say(res.message);
            render();
          }
        },
      });
    }

    container.querySelector('#mtCycleBack')?.addEventListener('click', () => { clearAuto(); stopSpeech(); onBack?.(); });
    container.querySelectorAll('.mt-phase-tab').forEach(btn => btn.addEventListener('click', () => setPhase(btn.dataset.phase)));
    container.querySelector('#mtStepPrev')?.addEventListener('click', () => {
      if (stepIdx > 0) { stepIdx -= 1; sfxStep(); say(prob.steps[stepIdx]?.speech || ''); render(); }
    });
    container.querySelector('#mtStepNext')?.addEventListener('click', () => {
      if (stepIdx < prob.steps.length - 1) { stepIdx += 1; sfxStep(); say(prob.steps[stepIdx]?.speech || ''); render(); }
      else { engine.markPhaseDone(skill.id, 'show'); setPhase('guided'); }
    });
    container.querySelectorAll('.mt-dkey').forEach(btn => btn.addEventListener('click', () => handleGuidedDigit(btn.dataset.d)));
    container.querySelectorAll('.mt-pkey').forEach(btn => btn.addEventListener('click', () => {
      if (phase === 'guided') handleGuidedDigit(btn.dataset.k);
      else handleSoloInput(btn.dataset.k);
    }));
    container.querySelector('#mtAskHint')?.addEventListener('click', () => {
      if (hintLevel < prob.hints.length) { hintLevel += 1; mood = 'pensando'; sfxStep(); say(prob.hints[hintLevel - 1]); render(); }
    });
    container.querySelector('#mtSeeExample')?.addEventListener('click', () => setPhase('show'));
    container.querySelector('#mtBannerCta')?.addEventListener('click', () => banner?.ctaAction?.());
    container.querySelector('#mtBannerAlt')?.addEventListener('click', () => banner?.altAction?.());
  }

  function onKey(e) {
    if (!container.isConnected) { window.removeEventListener('keydown', onKey); return; }
    if (e.key >= '0' && e.key <= '9') {
      if (phase === 'guided') handleGuidedDigit(e.key);
      else if (phase === 'solo') handleSoloInput(e.key);
    } else if (e.key === 'Backspace') {
      if (phase === 'guided' && !prob.vertical) handleGuidedDigit('del');
      else if (phase === 'solo') handleSoloInput('del');
    } else if (e.key === 'ArrowLeft' && phase === 'solo' && workpad) {
      e.preventDefault();
      workpad.selectCol(Math.min(workpad.W - 1, workpad.activeCol + 1));
      render();
    } else if (e.key === 'ArrowRight' && phase === 'solo' && workpad) {
      e.preventDefault();
      workpad.selectCol(Math.max(0, workpad.activeCol - 1));
      render();
    } else if ((e.key === 'ArrowUp' || e.key === '+') && (phase === 'solo' || phase === 'guided') && workpad) {
      e.preventDefault();
      container.querySelector('.mt-carry-cta')?.click();
    } else if (e.key === 'Enter') {
      if (phase === 'show') container.querySelector('#mtStepNext')?.click();
      else if (phase === 'guided' && !prob.vertical) handleGuidedDigit('enter');
      else if (phase === 'solo') handleSoloInput('enter');
    }
  }
  window.addEventListener('keydown', onKey);

  setPhase(phase);

  return () => {
    clearAuto();
    stopSpeech();
    window.removeEventListener('keydown', onKey);
  };
}
