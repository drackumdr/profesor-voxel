// Mapa de Habilidades (30 nodos en grafo de prerrequisitos + Maestría Infinita ★)
// Currículo conceptual progresivo inspirado en matemáticas visuales y comprensión profunda

export const BRANCHES = [
  { id: 'pv',      name: 'Valor Posicional',      color: '#38bdf8', desc: 'Contar, decenas, canje 10→1 y números grandes' },
  { id: 'add',     name: 'Suma',                  color: '#4ade80', desc: 'Sumas verticales, llevadas y decimales visuales' },
  { id: 'sub',     name: 'Resta y Ecuaciones',    color: '#fb923c', desc: 'Restas con préstamo y número oculto' },
  { id: 'mul',     name: 'Multiplicación',        color: '#c084fc', desc: 'Grupos, tablas, vertical y modelo de área' },
  { id: 'divfrac', name: 'División y Fracciones', color: '#f472b6', desc: 'Reparto justo, cortes y suma de fracciones' },
  { id: 'mental',  name: 'Cálculo y Patrones',    color: '#facc15', desc: 'Estrategias mentales, sucesiones y binario' },
];

export const BRANCH_MAP = Object.fromEntries(BRANCHES.map(b => [b.id, b]));

export const ri = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function makeVerticalAddSteps(a, b) {
  const A = String(a).split('').reverse().map(Number);
  const B = String(b).split('').reverse().map(Number);
  const cols = ['Unidades', 'Decenas', 'Centenas', 'Millares', 'Decenas de millar'];
  const n = Math.max(A.length, B.length);
  const steps = [];
  const res = [];
  let carry = 0;
  for (let i = 0; i < n; i++) {
    const x = A[i] || 0;
    const y = B[i] || 0;
    const s = x + y + carry;
    const d = s % 10;
    const c = Math.floor(s / 10);
    res[i] = d;
    steps.push({
      col: i,
      digit: d,
      carryIn: carry,
      carryOut: c,
      speech: carry
        ? `${cols[i]}: ${x} más ${y} más ${carry} que llevamos son ${s}. Escribimos ${d}${c ? `, llevo ${c} y se pasa a la columna de ${cols[i + 1] || 'la izquierda'}` : ''}.`
        : `${cols[i]}: ${x} más ${y} son ${s}. Escribimos ${d}${c ? `, llevo ${c} y se pasa a la columna de ${cols[i + 1] || 'la izquierda'}` : ''}.`,
      short: `${cols[i]}: ${x} + ${y}${carry ? ` + ${carry}` : ''} = ${s}${c ? ` (llevo ${c} → ${cols[i + 1] || ''})` : ''}`,
      res: res.slice(),
    });
    carry = c;
  }
  if (carry) {
    res[n] = carry;
    steps.push({
      col: n,
      digit: carry,
      carryIn: carry,
      carryOut: 0,
      speech: `Bajamos el ${carry} que llevamos a las ${cols[n] || 'siguiente columna'}.`,
      short: `Bajamos ${carry} → resultado ${a + b}`,
      res: res.slice(),
    });
  }
  return steps;
}

export function makeVerticalSubSteps(a, b) {
  const A = String(a).split('').reverse().map(Number);
  const B = String(b).split('').reverse().map(Number);
  const cols = ['Unidades', 'Decenas', 'Centenas', 'Millares'];
  const n = A.length;
  const steps = [];
  const res = [];
  let borrow = 0;
  for (let i = 0; i < n; i++) {
    const rawTop = A[i] || 0;
    const y = B[i] || 0;
    let top = rawTop - borrow;
    let nextBorrow = 0;
    let speech = '';
    if (top < 0) {
      top += 10;
      nextBorrow = 1;
      speech = `${cols[i]}: prestamos 1 y pedimos 1 prestado a ${cols[i + 1] || 'la izquierda'}: ${top} menos ${y} son ${top - y}.`;
    } else if (top < y) {
      top += 10;
      nextBorrow = 1;
      speech = `${cols[i]}: como ${top - 10} es menor que ${y}, pedimos 1 prestado a la columna de ${cols[i + 1] || 'la izquierda'}: ${top} menos ${y} son ${top - y}.`;
    } else {
      speech = `${cols[i]}: ${borrow ? `${rawTop} menos 1 prestado es ${top}. ` : ''}${top} menos ${y} son ${top - y}.`;
    }
    const d = top - y;
    res[i] = d;
    steps.push({
      col: i,
      digit: d,
      borrowIn: borrow,
      borrowOut: nextBorrow,
      effectiveTop: top,
      speech,
      short: `${cols[i]}: ${top} − ${y} = ${d}${nextBorrow ? ' (pide 1)' : ''}`,
      res: res.slice(),
    });
    borrow = nextBorrow;
  }
  return steps;
}

export function makeVerticalMulSteps(big, small) {
  const A = String(big).split('').reverse().map(Number);
  const cols = ['Unidades', 'Decenas', 'Centenas', 'Millares'];
  const steps = [];
  const res = [];
  let carry = 0;
  for (let i = 0; i < A.length; i++) {
    const p = A[i] * small + carry;
    const d = p % 10;
    const c = Math.floor(p / 10);
    res[i] = d;
    steps.push({
      col: i,
      digit: d,
      carryIn: carry,
      carryOut: c,
      speech: `${cols[i]}: ${A[i]} por ${small}${carry ? ` más ${carry} que llevamos` : ''} son ${p}. Escribimos ${d}${c ? `, llevo ${c} y se pasa a la columna de ${cols[i + 1] || 'la izquierda'}` : ''}.`,
      short: `${cols[i]}: ${A[i]} × ${small}${carry ? ` + ${carry}` : ''} = ${p}${c ? ` (llevo ${c} → ${cols[i + 1] || ''})` : ''}`,
      res: res.slice(),
    });
    carry = c;
  }
  if (carry) {
    res[A.length] = carry;
    steps.push({
      col: A.length,
      digit: carry,
      carryIn: carry,
      carryOut: 0,
      speech: `Bajamos el ${carry} final. Resultado: ${big * small}.`,
      short: `Bajamos ${carry} → ${big * small}`,
      res: res.slice(),
    });
  }
  return steps;
}

// 30 habilidades organizadas en 6 columnas x 5 filas (tier scales endlessly when mastery reaches 100%)
export const SKILLS = [
  // ===== RAMA 1: VALOR POSICIONAL (col 0) =====
  {
    id: 'count_10', title: 'Contar y Agrupar', short: 'Contar bloques', branch: 'pv', prereqs: [], minigame: 'place_value', col: 0, row: 0,
    makeProblem(tier = 0) {
      const a = ri(2 + tier, 6 + tier * 2), b = ri(1, 4 + tier);
      const ans = a + b;
      return {
        skillId: this.id, type: 'visual_count', op: '+', a, b, answer: ans, operands: [a, b],
        text: `${a} + ${b}`, prompt: `Junta ${a} bloques y ${b} bloques`,
        visual: { kind: 'blocks', groups: [a, b] },
        steps: [
          { speech: `Empezamos con ${a} bloques.`, short: `Primer grupo: ${a}`, highlight: 0 },
          { speech: `Agregamos ${b} bloques más y contamos desde ${a}.`, short: `Sumamos ${b} bloques`, highlight: 1 },
          { speech: `En total tenemos ${ans} bloques.`, short: `Total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Cuenta empezando desde ${a}.`,
          `Avanza ${b} pasos: ${Array.from({ length: Math.min(b, 6) }, (_, i) => a + i + 1).join(', ')}.`,
          `Juntar ${a} y ${b} da ${ans}.`,
        ],
      };
    },
  },
  {
    id: 'make_10', title: 'Amigos del 10', short: 'Completar decenas', branch: 'pv', prereqs: ['count_10'], minigame: 'place_value', col: 0, row: 1,
    makeProblem(tier = 0) {
      const target = tier === 0 ? 10 : pick([20, 30, 50, 100]);
      const a = tier === 0 ? ri(1, 9) : ri(Math.floor(target * 0.2), target - 2);
      const ans = target - a;
      return {
        skillId: this.id, type: 'make10', op: '+', a, b: ans, answer: ans, operands: [a, target],
        text: `${a} + ? = ${target}`, prompt: `¿Cuánto falta a ${a} para llegar a ${target}?`,
        visual: target === 10 ? { kind: 'tenframe', filled: a, target: 10 } : { kind: 'numberline', start: a, jump: ans, end: target, hideJump: true },
        steps: [
          { speech: `Tenemos ${a} y queremos llegar exacto a ${target}.`, short: `Inicio: ${a} → Meta: ${target}`, highlight: 0 },
          { speech: `Contamos cuánto falta para completar ${target}.`, short: `Faltan ${ans}`, highlight: 1 },
          { speech: `${a} más ${ans} completan ${target}.`, short: `${a} + ${ans} = ${target}`, highlight: 2, final: true },
        ],
        hints: [
          target === 10 ? `Cuenta los huecos vacíos en la caja de 10.` : `Primero completa la decena siguiente desde ${a}.`,
          `Piensa: ${target} − ${a}.`,
          `El número que falta es ${ans}.`,
        ],
      };
    },
  },
  {
    id: 'pv_tens', title: 'Unidades y Decenas', short: 'Canje 10 → 1', branch: 'pv', prereqs: ['make_10'], minigame: 'place_value', col: 0, row: 2,
    makeProblem(tier = 0) {
      const tens = ri(1, 8), ones = tier > 0 ? ri(10, 18) : ri(1, 9);
      const ans = tens * 10 + ones;
      return {
        skillId: this.id, type: 'pv', a: tens, b: ones, answer: ans, operands: [tens * 10, ones],
        text: `${tens}D + ${ones}U`, prompt: `¿Qué número forman ${tens} decenas y ${ones} unidades?`,
        visual: { kind: 'pv', h: 0, t: tens, o: ones },
        steps: [
          { speech: `${tens} decenas valen ${tens * 10}.`, short: `${tens}D = ${tens * 10}`, highlight: 0 },
          { speech: ones >= 10 ? `¡Ojo! ${ones} unidades tienen 1 decena extra y ${ones - 10} sueltas.` : `Agregamos ${ones} unidades sueltas.`, short: `+ ${ones}U`, highlight: 1 },
          { speech: `Juntos forman el número ${ans}.`, short: `Total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Cada decena vale 10: ${tens} decenas son ${tens * 10}.`,
          ones >= 10 ? `Canjea 10 unidades por 1 decena más: tendrás ${tens + 1} decenas y ${ones - 10} unidades.` : `Suma ${tens * 10} + ${ones}.`,
          `El resultado es ${ans}.`,
        ],
      };
    },
  },
  {
    id: 'pv_hundreds', title: 'Centenas y Valor', short: 'C · D · U', branch: 'pv', prereqs: ['pv_tens'], minigame: 'place_value', col: 0, row: 3,
    makeProblem(tier = 0) {
      const h = ri(1, 5 + Math.min(tier, 3)), t = ri(1, 8), o = ri(0, 9);
      const ans = h * 100 + t * 10 + o;
      return {
        skillId: this.id, type: 'pv', a: h * 100, b: t * 10 + o, answer: ans, operands: [h * 100, t * 10 + o],
        text: `${h}C + ${t}D + ${o}U`, prompt: `Forma el número con ${h}C, ${t}D y ${o}U`,
        visual: { kind: 'pv', h, t, o },
        steps: [
          { speech: `${h} centenas valen ${h * 100}.`, short: `${h}C = ${h * 100}`, highlight: 0 },
          { speech: `${t} decenas valen ${t * 10} y sumamos ${o} unidades.`, short: `${t}D = ${t * 10}, ${o}U = ${o}`, highlight: 1 },
          { speech: `El número completo es ${ans}.`, short: `Total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Coloca cada dígito en su posición: Centenas, Decenas, Unidades.`,
          `${h * 100} + ${t * 10} + ${o}.`,
          `Empieza por ${h}, sigue ${t} y termina en ${o}.`,
        ],
      };
    },
  },
  {
    id: 'pv_thousands', title: 'Millares y Grandes', short: 'M · C · D · U', branch: 'pv', prereqs: ['pv_hundreds'], minigame: 'place_value', col: 0, row: 4,
    makeProblem(tier = 0) {
      const m = ri(1, 4 + Math.min(tier * 2, 5)), h = ri(0, 8), t = ri(1, 9), o = ri(0, 9);
      const ans = m * 1000 + h * 100 + t * 10 + o;
      return {
        skillId: this.id, type: 'pv', a: m * 1000 + h * 100, b: t * 10 + o, answer: ans, operands: [m * 1000, h * 100 + t * 10 + o],
        text: `${m}M + ${h}C + ${t}D + ${o}U`, prompt: `Arma el número de 4 cifras`,
        visual: { kind: 'pv', h, t, o, m },
        steps: [
          { speech: `${m} millares son ${m * 1000}.`, short: `${m}M = ${m * 1000}`, highlight: 0 },
          { speech: `Sumamos ${h} centenas (${h * 100}), ${t} decenas (${t * 10}) y ${o} unidades.`, short: `+ ${h * 100} + ${t * 10} + ${o}`, highlight: 1 },
          { speech: `El número final es ${ans}.`, short: `Total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Cada millar vale 1000.`,
          `Alinea los 4 dígitos: ${m}, ${h}, ${t}, ${o}.`,
          `El número es ${ans}.`,
        ],
      };
    },
  },

  // ===== RAMA 2: SUMA (col 1) =====
  {
    id: 'add_basic', title: 'Sumas Básicas', short: 'Suma hasta 18', branch: 'add', prereqs: ['count_10'], minigame: 'race', col: 1, row: 0,
    makeProblem(tier = 0) {
      const a = ri(3 + tier * 2, 9 + tier * 5), b = ri(2, 9 + tier * 2);
      const ans = a + b;
      return {
        skillId: this.id, type: 'add', op: '+', a, b, answer: ans, operands: [a, b],
        text: `${a} + ${b}`, prompt: `Suma ${a} + ${b}`,
        vertical: true,
        steps: makeVerticalAddSteps(a, b),
        hints: [
          `Empieza en ${Math.max(a, b)} y suma ${Math.min(a, b)}.`,
          `Suma primero las unidades de la derecha.`,
          `El total está entre ${ans - 1} y ${ans + 1}.`,
        ],
      };
    },
  },
  {
    id: 'add_no_carry', title: 'Suma sin Llevar', short: '2 cifras directas', branch: 'add', prereqs: ['add_basic', 'pv_tens'], minigame: 'race', col: 1, row: 1,
    makeProblem(tier = 0) {
      const u1 = ri(1, 5), u2 = ri(1, 9 - u1);
      const d1 = ri(1, 5), d2 = ri(1, 9 - d1);
      const c1 = tier > 0 ? ri(1, 4) : 0, c2 = tier > 0 ? ri(1, 9 - c1) : 0;
      const a = c1 * 100 + d1 * 10 + u1, b = c2 * 100 + d2 * 10 + u2;
      return {
        skillId: this.id, type: 'add', op: '+', a, b, answer: a + b, operands: [a, b],
        text: `${a} + ${b}`, prompt: `Suma columna por columna`,
        vertical: true,
        steps: makeVerticalAddSteps(a, b),
        hints: [
          `Empieza por la derecha (Unidades): ${u1} + ${u2} = ${u1 + u2}.`,
          `Ahora suma las Decenas: ${d1} + ${d2} = ${d1 + d2}.`,
          `Junta las columnas de izquierda a derecha.`,
        ],
      };
    },
  },
  {
    id: 'add_carry_1', title: 'Suma con Llevada', short: 'Ficha que salta', branch: 'add', prereqs: ['add_no_carry'], minigame: 'race', col: 1, row: 2,
    makeProblem(tier = 0) {
      const u1 = ri(4, 9), u2 = ri(10 - u1, 9);
      const d1 = ri(1 + Math.min(tier, 2), 6), d2 = ri(1, 8 - d1 + Math.min(tier, 3));
      const a = d1 * 10 + u1, b = d2 * 10 + u2;
      return {
        skillId: this.id, type: 'add', op: '+', a, b, answer: a + b, operands: [a, b],
        text: `${a} + ${b}`, prompt: `¡Cuidado con la llevada!`,
        vertical: true,
        steps: makeVerticalAddSteps(a, b),
        hints: [
          `Unidades: ${u1} + ${u2} = ${u1 + u2}.`,
          `Escribe ${(u1 + u2) % 10} y sube 1 ficha de llevada a las Decenas.`,
          `Decenas: ${d1} + ${d2} + 1 = ${d1 + d2 + 1}.`,
        ],
      };
    },
  },
  {
    id: 'add_carry_2', title: 'Suma de 3 Cifras', short: 'Doble llevada', branch: 'add', prereqs: ['add_carry_1', 'pv_hundreds'], minigame: 'race', col: 1, row: 3,
    makeProblem(tier = 0) {
      const u1 = ri(5, 9), u2 = ri(10 - u1, 9);
      const d1 = ri(4, 9), d2 = ri(10 - d1, 9);
      const c1 = ri(1 + Math.min(tier, 3), 6), c2 = ri(1, 5 + Math.min(tier, 3));
      const a = c1 * 100 + d1 * 10 + u1;
      const b = c2 * 100 + d2 * 10 + u2;
      return {
        skillId: this.id, type: 'add', op: '+', a, b, answer: a + b, operands: [a, b],
        text: `${a} + ${b}`, prompt: `Suma vertical de 3 cifras`,
        vertical: true,
        steps: makeVerticalAddSteps(a, b),
        hints: [
          `Unidades: ${u1} + ${u2} = ${u1 + u2} → anota ${(u1 + u2) % 10} y lleva 1.`,
          `Decenas: ${d1} + ${d2} + 1 = ${d1 + d2 + 1} → anota ${(d1 + d2 + 1) % 10} y lleva 1.`,
          `Centenas: ${c1} + ${c2} + 1 = ${c1 + c2 + 1}.`,
        ],
      };
    },
  },
  {
    id: 'add_money', title: 'Suma de Monedas', short: 'Combinar billetes', branch: 'add', prereqs: ['add_carry_2'], minigame: 'race', col: 1, row: 4,
    makeProblem(tier = 0) {
      const a = ri(15, 45 + tier * 20) * 5;
      const b = ri(12, 38 + tier * 15) * 5;
      const ans = a + b;
      return {
        skillId: this.id, type: 'add', op: '+', a, b, answer: ans, operands: [a, b],
        text: `$${a} + $${b}`, prompt: `Suma el total de monedas`,
        vertical: true,
        steps: makeVerticalAddSteps(a, b),
        hints: [
          `Suma primero las monedas sueltas (Unidades): ${a % 10} + ${b % 10}.`,
          `Luego suma las decenas y centenas con calma.`,
          `El total es ${ans} monedas.`,
        ],
      };
    },
  },

  // ===== RAMA 3: RESTA Y ECUACIONES (col 2) =====
  {
    id: 'sub_basic', title: 'Restas Básicas', short: 'Quitar hasta 15', branch: 'sub', prereqs: ['add_basic'], minigame: 'race', col: 2, row: 0,
    makeProblem(tier = 0) {
      const a = ri(6 + tier * 2, 16 + tier * 5), b = ri(2, Math.min(9 + tier * 2, a - 1));
      return {
        skillId: this.id, type: 'sub', op: '−', a, b, answer: a - b, operands: [a, b],
        text: `${a} − ${b}`, prompt: `¿Cuánto queda?`,
        vertical: true,
        steps: makeVerticalSubSteps(a, b),
        hints: [
          `Empieza en ${a} y retrocede ${b} pasos.`,
          `También puedes pensar: ¿qué número + ${b} da ${a}?`,
          `El resultado es cercano a ${a - b}.`,
        ],
      };
    },
  },
  {
    id: 'sub_no_borrow', title: 'Resta sin Prestar', short: '2 cifras directas', branch: 'sub', prereqs: ['sub_basic', 'pv_tens'], minigame: 'race', col: 2, row: 1,
    makeProblem(tier = 0) {
      const u2 = ri(1, 5), u1 = ri(u2, 9);
      const d2 = ri(1, 5), d1 = ri(d2 + 1, 9);
      const c2 = tier > 0 ? ri(1, 4) : 0, c1 = tier > 0 ? ri(c2 + 1, 9) : 0;
      const a = c1 * 100 + d1 * 10 + u1, b = c2 * 100 + d2 * 10 + u2;
      return {
        skillId: this.id, type: 'sub', op: '−', a, b, answer: a - b, operands: [a, b],
        text: `${a} − ${b}`, prompt: `Resta columna por columna`,
        vertical: true,
        steps: makeVerticalSubSteps(a, b),
        hints: [
          `Unidades: ${u1} − ${u2} = ${u1 - u2}.`,
          `Decenas: ${d1} − ${d2} = ${d1 - d2}.`,
          `Junta los dígitos en orden.`,
        ],
      };
    },
  },
  {
    id: 'sub_borrow_1', title: 'Resta con Préstamo', short: 'Pedir 1 decena', branch: 'sub', prereqs: ['sub_no_borrow'], minigame: 'race', col: 2, row: 2,
    makeProblem(tier = 0) {
      const u1 = ri(1, 6), u2 = ri(u1 + 1, 9);
      const d2 = ri(1, 5), d1 = ri(d2 + 2, 9);
      const a = d1 * 10 + u1 + tier * 100, b = d2 * 10 + u2;
      return {
        skillId: this.id, type: 'sub', op: '−', a, b, answer: a - b, operands: [a, b],
        text: `${a} − ${b}`, prompt: `Pide prestado a la decena`,
        vertical: true,
        steps: makeVerticalSubSteps(a, b),
        hints: [
          `Como ${u1} < ${u2}, pide 1 decena: ${u1} se vuelve ${u1 + 10}.`,
          `Unidades: ${u1 + 10} − ${u2} = ${u1 + 10 - u2}.`,
          `Recuerda restar 1 a la decena que prestó.`,
        ],
      };
    },
  },
  {
    id: 'sub_borrow_zero', title: 'Resta de 3 Cifras', short: 'Préstamos en cadena', branch: 'sub', prereqs: ['sub_borrow_1', 'pv_hundreds'], minigame: 'race', col: 2, row: 3,
    makeProblem(tier = 0) {
      const c1 = ri(3 + Math.min(tier, 3), 9), c2 = ri(1, c1 - 1);
      const u1 = ri(0, 5), u2 = ri(u1 + 1, 9);
      const d1 = pick([0, 1, 2]), d2 = ri(d1 + 1, 8);
      const a = c1 * 100 + d1 * 10 + u1;
      const b = c2 * 100 + d2 * 10 + u2;
      return {
        skillId: this.id, type: 'sub', op: '−', a, b, answer: a - b, operands: [a, b],
        text: `${a} − ${b}`, prompt: `Resta vertical de 3 cifras`,
        vertical: true,
        steps: makeVerticalSubSteps(a, b),
        hints: [
          `Unidades: ${u1 + 10} − ${u2} = ${u1 + 10 - u2} (pide 1 a la decena).`,
          `Si la decena era 0, pide a la centena y queda en 9.`,
          `Comprueba sumando tu respuesta + ${b} = ${a}.`,
        ],
      };
    },
  },
  {
    id: 'sub_missing', title: 'Número Secreto (x)', short: 'Álgebra temprana', branch: 'sub', prereqs: ['sub_borrow_1'], minigame: 'race', col: 2, row: 4,
    makeProblem(tier = 0) {
      const x = ri(6 + tier * 5, 28 + tier * 15);
      const a = ri(8 + tier * 4, 35 + tier * 10);
      const tot = x + a;
      return {
        skillId: this.id, type: 'comb', op: '+', a, b: tot, answer: x, operands: [x, a],
        text: `x + ${a} = ${tot}`, prompt: `Descubre el valor secreto de x`,
        visual: { kind: 'numberline', start: a, jump: x, end: tot, hideJump: true },
        steps: [
          { speech: `Queremos saber qué número x, al sumarle ${a}, llega a ${tot}.`, short: `x + ${a} = ${tot}`, highlight: 0 },
          { speech: `Usamos la operación contraria: restamos ${tot} menos ${a}.`, short: `x = ${tot} − ${a}`, highlight: 1 },
          { speech: `${tot} menos ${a} es ${x}. ¡Descubrimos x!`, short: `x = ${x}`, highlight: 2, final: true },
        ],
        hints: [
          `Usa la operación inversa: x = ${tot} − ${a}.`,
          `Salta desde ${a} hasta ${tot} en la recta.`,
          `${x} + ${a} = ${tot}.`,
        ],
      };
    },
  },

  // ===== RAMA 4: MULTIPLICACIÓN (col 3) =====
  {
    id: 'mul_groups', title: 'Grupos Iguales', short: '¿Qué es multiplicar?', branch: 'mul', prereqs: ['add_no_carry'], minigame: 'array_grid', col: 3, row: 0,
    makeProblem(tier = 0) {
      const a = ri(2, 5 + Math.min(tier, 2)), b = ri(2, 5 + Math.min(tier, 2));
      const ans = a * b;
      return {
        skillId: this.id, type: 'mul', op: '×', a, b, answer: ans, operands: [a, b],
        text: `${a} × ${b}`, prompt: `${a} grupos de ${b} fichas`,
        visual: { kind: 'array', rows: a, cols: b },
        steps: [
          { speech: `${a} por ${b} son ${a} filas con ${b} fichas cada una.`, short: `${a} filas de ${b}`, highlight: 0 },
          { speech: `Contamos de ${b} en ${b}: ${Array.from({ length: a }, (_, i) => (i + 1) * b).join(', ')}.`, short: Array.from({ length: a }, (_, i) => (i + 1) * b).join(' · '), highlight: 1 },
          { speech: `En total hay ${ans} fichas.`, short: `${a} × ${b} = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Suma el ${b}, ${a} veces: ${Array(a).fill(b).join(' + ')}.`,
          `Cuenta fila por fila: ${Array.from({ length: a - 1 }, (_, i) => (i + 1) * b).join(', ')}…`,
          `Añade una fila más de ${b} para el total.`,
        ],
      };
    },
  },
  {
    id: 'mul_2_5_10', title: 'Tablas 2, 5 y 10', short: 'Saltos rápidos', branch: 'mul', prereqs: ['mul_groups'], minigame: 'array_grid', col: 3, row: 1,
    makeProblem(tier = 0) {
      const b = pick([2, 5, 10]), a = ri(2 + tier, 9 + tier * 3);
      const ans = a * b;
      return {
        skillId: this.id, type: 'mul', op: '×', a, b, answer: ans, operands: [a, b],
        text: `${a} × ${b}`, prompt: `Multiplica con saltos de ${b}`,
        visual: { kind: 'array', rows: Math.min(a, 6), cols: Math.min(b, 10) },
        steps: [
          { speech: b === 10 ? `Multiplicar por 10 es añadir un cero al ${a}.` : `Damos ${a} saltos de ${b}.`, short: b === 10 ? `${a} con 0 → ${ans}` : `${a} saltos de ${b}`, highlight: 0 },
          { speech: `Vamos contando: ${Array.from({ length: Math.min(a, 5) }, (_, i) => (i + 1) * b).join(', ')}…`, short: `Saltos de ${b}`, highlight: 1 },
          { speech: `${a} por ${b} es ${ans}.`, short: `${a} × ${b} = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          b === 10 ? `Solo agrega un 0 detrás del ${a}.` : b === 2 ? `Es el doble de ${a}.` : `Cuenta de 5 en 5.`,
          `El resultado termina en ${ans % 10}.`,
          `${a - 1} × ${b} = ${(a - 1) * b}, súmale ${b}.`,
        ],
      };
    },
  },
  {
    id: 'mul_3_4_6', title: 'Tablas 3, 4 y 6', short: 'Descomponer grupos', branch: 'mul', prereqs: ['mul_2_5_10'], minigame: 'array_grid', col: 3, row: 2,
    makeProblem(tier = 0) {
      const b = pick([3, 4, 6]), a = ri(3, 9 + Math.min(tier * 2, 4));
      const ans = a * b;
      return {
        skillId: this.id, type: 'mul', op: '×', a, b, answer: ans, operands: [a, b],
        text: `${a} × ${b}`, prompt: `Divide en grupos fáciles`,
        visual: { kind: 'array', rows: Math.min(a, 9), cols: b },
        steps: [
          { speech: `Truco visual: separamos ${b} en 2 y ${b - 2}.`, short: `${a}×2 + ${a}×${b - 2}`, highlight: 0 },
          { speech: `${a} por 2 es ${a * 2}, y ${a} por ${b - 2} es ${a * (b - 2)}.`, short: `${a * 2} + ${a * (b - 2)}`, highlight: 1 },
          { speech: `Sumamos las partes: ${ans}.`, short: `${a} × ${b} = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Separa ${b} en 2 y ${b - 2}: primero ${a} × 2 = ${a * 2}.`,
          `Ahora ${a} × ${b - 2} = ${a * (b - 2)}.`,
          `Suma ${a * 2} + ${a * (b - 2)}.`,
        ],
      };
    },
  },
  {
    id: 'mul_7_8_9', title: 'Tablas 7, 8 y 9', short: 'Truco del 5 y 10', branch: 'mul', prereqs: ['mul_3_4_6'], minigame: 'flashcards', col: 3, row: 3,
    makeProblem(tier = 0) {
      const b = pick([7, 8, 9]), a = ri(4, 9 + Math.min(tier * 2, 4));
      const ans = a * b;
      return {
        skillId: this.id, type: 'mul', op: '×', a, b, answer: ans, operands: [a, b],
        text: `${a} × ${b}`, prompt: `Usa el truco del 5 o del 10`,
        visual: { kind: 'array', rows: Math.min(a, 9), cols: b },
        steps: [
          { speech: b === 9 ? `Truco del 9: calcula ${a} por 10 y resta ${a}.` : `Separa ${b} en 5 más ${b - 5}.`, short: b === 9 ? `${a}×10 − ${a}` : `${a}×5 + ${a}×${b - 5}`, highlight: 0 },
          { speech: b === 9 ? `${a * 10} menos ${a} es ${ans}.` : `${a * 5} más ${a * (b - 5)} es ${ans}.`, short: b === 9 ? `${a * 10} − ${a} = ${ans}` : `${a * 5} + ${a * (b - 5)} = ${ans}`, highlight: 1 },
          { speech: `¡Exacto! ${a} por ${b} es ${ans}.`, short: `${a} × ${b} = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          b === 9 ? `${a} × 10 = ${a * 10}, ahora quita un ${a}.` : `Empieza con ${a} × 5 = ${a * 5}.`,
          b === 9 ? `Calcula ${a * 10} − ${a}.` : `Suma ${a} × ${b - 5} = ${a * (b - 5)}.`,
          `El resultado está entre ${ans - 2} y ${ans + 2}.`,
        ],
      };
    },
  },
  {
    id: 'mul_2x1', title: 'Multiplicación Vertical', short: '2 cifras × 1 y Área', branch: 'mul', prereqs: ['mul_3_4_6', 'add_carry_1'], minigame: 'array_grid', col: 3, row: 4,
    makeProblem(tier = 0) {
      const a = ri(13, 49 + tier * 20), b = ri(2, 6 + Math.min(tier, 3));
      return {
        skillId: this.id, type: 'mul', op: '×', a, b, answer: a * b, operands: [a, b],
        text: `${a} × ${b}`, prompt: `Multiplica por columnas`,
        vertical: true,
        steps: makeVerticalMulSteps(a, b),
        hints: [
          `Unidades: ${a % 10} × ${b} = ${(a % 10) * b}.`,
          `Escribe ${((a % 10) * b) % 10} y lleva ${Math.floor(((a % 10) * b) / 10)} a las Decenas.`,
          `Decenas: ${Math.floor(a / 10)} × ${b} + llevada.`,
        ],
      };
    },
  },

  // ===== RAMA 5: DIVISIÓN Y FRACCIONES (col 4) =====
  {
    id: 'div_share', title: 'Reparto Justo', short: 'Dividir en platos', branch: 'divfrac', prereqs: ['mul_2_5_10'], minigame: 'fraction_cut', col: 4, row: 0,
    makeProblem(tier = 0) {
      const b = ri(2, 5 + Math.min(tier, 2)), q = ri(2, 6 + Math.min(tier * 2, 4)), a = b * q;
      return {
        skillId: this.id, type: 'div', op: '÷', a, b, answer: q, operands: [a, b],
        text: `${a} ÷ ${b}`, prompt: `Reparte ${a} en ${b} platos iguales`,
        visual: { kind: 'share', total: a, groups: b, each: q },
        steps: [
          { speech: `Queremos repartir ${a} fichas en ${b} platos iguales.`, short: `${a} fichas → ${b} platos`, highlight: 0 },
          { speech: `Pregúntate: ¿qué número por ${b} da ${a}?`, short: `? × ${b} = ${a}`, highlight: 1 },
          { speech: `Cada plato recibe ${q} fichas porque ${q} por ${b} es ${a}.`, short: `${a} ÷ ${b} = ${q}`, highlight: 2, final: true },
        ],
        hints: [
          `Cuenta de ${b} en ${b} hasta llegar a ${a}.`,
          `Saltos: ${Array.from({ length: Math.min(q, 8) }, (_, i) => (i + 1) * b).join(', ')}.`,
          `¿Cuántos saltos diste?`,
        ],
      };
    },
  },
  {
    id: 'div_facts', title: 'Divisiones Exactas', short: 'Inversa de tablas', branch: 'divfrac', prereqs: ['div_share', 'mul_3_4_6'], minigame: 'flashcards', col: 4, row: 1,
    makeProblem(tier = 0) {
      const b = ri(3, 9 + Math.min(tier, 3)), q = ri(2, 9 + Math.min(tier * 2, 5)), a = b * q;
      return {
        skillId: this.id, type: 'div', op: '÷', a, b, answer: q, operands: [a, b],
        text: `${a} ÷ ${b}`, prompt: `Usa la tabla del ${b}`,
        visual: { kind: 'share', total: a, groups: Math.min(b, 8), each: Math.min(q, 8) },
        steps: [
          { speech: `Buscamos qué número multiplicado por ${b} da ${a}.`, short: `${b} × ? = ${a}`, highlight: 0 },
          { speech: `Referencia rápida: ${b} por 5 son ${b * 5}.`, short: `${b} × 5 = ${b * 5}`, highlight: 1 },
          { speech: `${b} por ${q} es ${a}, así que el resultado es ${q}.`, short: `${a} ÷ ${b} = ${q}`, highlight: 2, final: true },
        ],
        hints: [
          `Usa la tabla del ${b}: ${b} × 5 = ${b * 5}.`,
          q > 5 ? `Como ${a} > ${b * 5}, la respuesta es mayor que 5.` : `Como ${a} ≤ ${b * 5}, es 5 o menor.`,
          `Comprueba: ${b} × ${q} = ${a}.`,
        ],
      };
    },
  },
  {
    id: 'frac_unit', title: 'Partes de una Pizza', short: 'Fracciones básicas', branch: 'divfrac', prereqs: ['div_share'], minigame: 'fraction_cut', col: 4, row: 2,
    makeProblem() {
      const den = pick([2, 3, 4, 6, 8]);
      const num = ri(1, den - 1);
      return {
        skillId: this.id, type: 'frac_count', a: num, b: den, answer: num, operands: [num, den],
        text: `${num}/${den}`, prompt: `¿Cuántas porciones pintadas son ${num}/${den}?`,
        visual: { kind: 'fraction', num, den },
        steps: [
          { speech: `El número de abajo (${den}) dice en cuántas partes iguales cortamos.`, short: `Denominador = ${den}`, highlight: 0 },
          { speech: `El número de arriba (${num}) dice cuántas porciones tomamos.`, short: `Numerador = ${num}`, highlight: 1 },
          { speech: `Tomamos ${num} de las ${den} partes.`, short: `Respuesta = ${num}`, highlight: 2, final: true },
        ],
        hints: [
          `Mira las porciones iluminadas en el dibujo.`,
          `El numerador (arriba) de ${num}/${den} te dice cuántas son.`,
          `Son exactamente ${num} porciones.`,
        ],
      };
    },
  },
  {
    id: 'frac_equiv', title: 'Fracciones Equivalentes', short: 'Mismo tamaño', branch: 'divfrac', prereqs: ['frac_unit'], minigame: 'fraction_cut', col: 4, row: 3,
    makeProblem(tier = 0) {
      const base = pick([[1, 2, 2], [1, 2, 3], [1, 2, 4], [1, 3, 2], [2, 3, 2], [1, 4, 2], [3, 4, 2], [2, 5, 2]]);
      const [n, d, mult0] = base;
      const mult = tier > 0 ? mult0 + 1 : mult0;
      const newN = n * mult, newD = d * mult;
      return {
        skillId: this.id, type: 'frac_equiv', a: n, b: d, mult, answer: newN, operands: [n, newD],
        text: `${n}/${d} = ?/${newD}`, prompt: `¿Cuántos ${newD}-avos igualan a ${n}/${d}?`,
        visual: { kind: 'fraction_eq', n, d, newN, newD },
        steps: [
          { speech: `Comparamos dos barras iguales: una en ${d} partes y otra en ${newD}.`, short: `${d} → ${newD} (×${mult})`, highlight: 0 },
          { speech: `Cada parte se dividió en ${mult}, así que multiplicamos arriba por ${mult}.`, short: `${n} × ${mult} = ${newN}`, highlight: 1 },
          { speech: `${n}/${d} cubre exactamente lo mismo que ${newN}/${newD}.`, short: `? = ${newN}`, highlight: 2, final: true },
        ],
        hints: [
          `De ${d} a ${newD} multiplicamos por ${mult}.`,
          `Haz lo mismo arriba: ${n} × ${mult}.`,
          `Observa las barras: caben ${newN} porciones pequeñas.`,
        ],
      };
    },
  },
  {
    id: 'frac_add', title: 'Suma de Fracciones', short: 'Igual denominador', branch: 'divfrac', prereqs: ['frac_equiv'], minigame: 'fraction_cut', col: 4, row: 4,
    makeProblem() {
      const den = pick([4, 5, 6, 8, 10]);
      const n1 = ri(1, Math.floor(den / 2));
      const n2 = ri(1, den - n1);
      const ans = n1 + n2;
      return {
        skillId: this.id, type: 'frac_add', a: n1, b: n2, den, answer: ans, operands: [n1, n2],
        text: `${n1}/${den} + ${n2}/${den} = ?/${den}`, prompt: `¿Cuántos ${den}-avos hay en total?`,
        visual: { kind: 'fraction', num: ans, den, splitAt: n1 },
        steps: [
          { speech: `Como las porciones son del mismo tamaño (${den}-avos), solo sumamos los números de arriba.`, short: `Mismo denominador: ${den}`, highlight: 0 },
          { speech: `${n1} porciones más ${n2} porciones son ${ans} porciones.`, short: `${n1} + ${n2} = ${ans}`, highlight: 1 },
          { speech: `En total tenemos ${ans}/${den}. Escribe ${ans}.`, short: `Respuesta = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Cuando el número de abajo es igual, suma solo los de arriba.`,
          `Calcula ${n1} + ${n2}.`,
          `Hay ${ans} porciones en total.`,
        ],
      };
    },
  },

  // ===== RAMA 6: CÁLCULO MENTAL Y PATRONES (col 5) =====
  {
    id: 'mental_doubles', title: 'Dobles y Casi-Dobles', short: 'Suma relámpago', branch: 'mental', prereqs: ['add_basic'], minigame: 'flashcards', col: 5, row: 0,
    makeProblem(tier = 0) {
      const a = ri(4 + tier * 4, 15 + tier * 10);
      const offset = pick([0, 1]);
      const b = a + offset;
      const ans = a + b;
      return {
        skillId: this.id, type: 'add', op: '+', a, b, answer: ans, operands: [a, b],
        text: `${a} + ${b}`, prompt: `Usa el doble de ${a}`,
        visual: { kind: 'blocks', groups: [Math.min(a, 15), Math.min(b, 15)] },
        steps: [
          { speech: `El doble de ${a} es ${a * 2}.`, short: `${a} + ${a} = ${a * 2}`, highlight: 0 },
          { speech: offset ? `Como ${b} es uno más, sumamos 1 al doble.` : `¡Es un doble exacto!`, short: offset ? `${a * 2} + 1` : `Doble exacto`, highlight: 1 },
          { speech: `${a} más ${b} son ${ans}.`, short: `Total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Primero el doble: ${a} + ${a} = ${a * 2}.`,
          offset ? `Ahora súmale 1 más.` : `¡Ya lo tienes!`,
          `${a} + ${b} = ${ans}.`,
        ],
      };
    },
  },
  {
    id: 'mental_comp', title: 'Truco del +9 y +19', short: 'Compensación mental', branch: 'mental', prereqs: ['mental_doubles', 'add_carry_1'], minigame: 'flashcards', col: 5, row: 1,
    makeProblem(tier = 0) {
      const a = ri(14 + tier * 10, 65 + tier * 30);
      const jump = pick(tier > 0 ? [9, 19, 29, 99] : [9, 19]);
      const round = jump + 1;
      const ans = a + jump;
      return {
        skillId: this.id, type: 'add', op: '+', a, b: jump, answer: ans, operands: [a, jump],
        text: `${a} + ${jump}`, prompt: `Suma ${round} y quita 1`,
        visual: { kind: 'numberline', start: a, jump: round, back: 1, end: ans },
        steps: [
          { speech: `Truco mental: ${jump} está a 1 paso de ${round}.`, short: `${jump} = ${round} − 1`, highlight: 0 },
          { speech: `Sumamos ${round} fácil: ${a} + ${round} = ${a + round}.`, short: `${a} + ${round} = ${a + round}`, highlight: 1 },
          { speech: `Quitamos 1 y llegamos a ${ans}.`, short: `${a + round} − 1 = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Suma ${round} primero: ${a} + ${round} = ${a + round}.`,
          `Ahora quita 1 porque sumaste 1 de más.`,
          `${a + round} − 1 = ${ans}.`,
        ],
      };
    },
  },
  {
    id: 'mul_area', title: 'Modelo de Área', short: 'Rectángulos parciales', branch: 'mental', prereqs: ['mul_2x1'], minigame: 'array_grid', col: 5, row: 2,
    makeProblem(tier = 0) {
      const a = ri(11, 16 + Math.min(tier * 3, 9));
      const b = ri(3, 8);
      const tens = Math.floor(a / 10) * 10;
      const ones = a % 10;
      const ans = a * b;
      return {
        skillId: this.id, type: 'mul', op: '×', a, b, answer: ans, operands: [a, b],
        text: `${a} × ${b}`, prompt: `Parte ${a} en ${tens} + ${ones}`,
        visual: { kind: 'area', tens, ones, b },
        steps: [
          { speech: `Partimos el rectángulo en dos: ${tens} por ${b} y ${ones} por ${b}.`, short: `(${tens}×${b}) + (${ones}×${b})`, highlight: 0 },
          { speech: `${tens} por ${b} son ${tens * b}, y ${ones} por ${b} son ${ones * b}.`, short: `${tens * b} + ${ones * b}`, highlight: 1 },
          { speech: `Sumamos las dos áreas: ${ans}.`, short: `Área total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Primera caja: ${tens} × ${b} = ${tens * b}.`,
          `Segunda caja: ${ones} × ${b} = ${ones * b}.`,
          `Suma las dos cajas: ${tens * b} + ${ones * b}.`,
        ],
      };
    },
  },
  {
    id: 'order_ops', title: 'Código Binario', short: 'Cartas de potencias', branch: 'mental', prereqs: ['mental_comp', 'div_facts'], minigame: 'flashcards', col: 5, row: 3,
    makeProblem(tier = 0) {
      const bitsCount = tier > 0 ? 5 : 4;
      const maxVal = (1 << bitsCount) - 1;
      const val = ri(3, maxVal);
      const bits = val.toString(2).padStart(bitsCount, '0');
      const weights = Array.from({ length: bitsCount }, (_, i) => 1 << (bitsCount - 1 - i));
      const active = weights.filter((_, i) => bits[i] === '1');
      return {
        skillId: this.id, type: 'binary', a: val, b: 2, answer: val, operands: [val, 2],
        text: `Binario ${bits}`, prompt: `Suma las cartas encendidas (${weights.join(' · ')})`,
        visual: { kind: 'binary', bits, weights },
        steps: [
          { speech: `Las cartas valen ${weights.join(', ')} de izquierda a derecha.`, short: `Pesos: ${weights.join(' · ')}`, highlight: 0 },
          { speech: `Solo sumamos las encendidas (con 1): ${active.join(' + ')}.`, short: `Encendidas: ${active.join(' + ')}`, highlight: 1 },
          { speech: `El número secreto en binario ${bits} es ${val}.`, short: `Total = ${val}`, highlight: 2, final: true },
        ],
        hints: [
          `Cada '1' enciende su carta de valor.`,
          `Suma: ${active.join(' + ')}.`,
          `La suma es ${val}.`,
        ],
      };
    },
  },
  {
    id: 'patterns_seq', title: 'Patrones y Combinadas', short: 'Desafíos infinitos', branch: 'mental', prereqs: ['order_ops', 'mul_area'], minigame: 'flashcards', col: 5, row: 4,
    makeProblem(tier = 0) {
      if (Math.random() < 0.5) {
        const start = ri(2, 12 + tier * 5);
        const step = ri(3, 9 + tier * 2);
        const seq = [start, start + step, start + step * 2, start + step * 3];
        const ans = start + step * 4;
        return {
          skillId: this.id, type: 'pattern', a: start, b: step, answer: ans, operands: seq,
          text: `${seq.join(', ')}, ?`, prompt: `Encuentra el patrón y el siguiente número`,
          visual: { kind: 'pattern', seq, step },
          steps: [
            { speech: `Observa cuánto crece cada salto: de ${seq[0]} a ${seq[1]} suma ${step}.`, short: `Patrón: +${step}`, highlight: 0 },
            { speech: `Comprobamos: ${seq[2]} más ${step} es ${seq[3]}. ¡El patrón es sumar ${step}!`, short: `${seq[3]} + ${step}`, highlight: 1 },
            { speech: `El siguiente número es ${ans}.`, short: `Respuesta = ${ans}`, highlight: 2, final: true },
          ],
          hints: [
            `Resta dos números vecinos: ${seq[1]} − ${seq[0]}.`,
            `Cada paso suma ${step}.`,
            `Calcula ${seq[3]} + ${step}.`,
          ],
        };
      }
      const a = ri(2 + tier, 7 + tier * 2), b = ri(2, 7 + tier), c = ri(2, 15 + tier * 5);
      const ans = a * b + c;
      return {
        skillId: this.id, type: 'comb', a, b, c, answer: ans, operands: [a, b, c],
        text: `${a} × ${b} + ${c}`, prompt: `Primero multiplica, luego suma`,
        steps: [
          { speech: `La multiplicación va primero: ${a} por ${b} son ${a * b}.`, short: `${a} × ${b} = ${a * b}`, highlight: 0 },
          { speech: `Ahora sumamos ${c}: ${a * b} más ${c}.`, short: `${a * b} + ${c}`, highlight: 1 },
          { speech: `El resultado es ${ans}.`, short: `Total = ${ans}`, highlight: 2, final: true },
        ],
        hints: [
          `Resuelve primero ${a} × ${b}.`,
          `${a} × ${b} = ${a * b}. Ahora suma ${c}.`,
          `${a * b} + ${c} = ${ans}.`,
        ],
      };
    },
  },
];

export const SKILL_MAP = Object.fromEntries(SKILLS.map(s => [s.id, s]));

export function getSkillById(id) {
  return SKILL_MAP[id] || SKILLS[0];
}
