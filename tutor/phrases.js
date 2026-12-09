// Banco unificado de frases del Profesor Voxel en español (México)
// Rotación sin repetir consecutivamente por categoría + textos pedagógicos migrados

export const PROF_FRIENDLY_GREETING = '👋 Profesor Voxel: ¡Busca cuadernos amarillos para aprender juntos!';

export function getProfesorFriendlyGreeting() {
  return PROF_FRIENDLY_GREETING;
}

export const PHRASE_POOLS = Object.freeze({
  welcome: Object.freeze([
    '¡Hola! Qué gusto verte. Vamos a descubrir matemáticas jugando.',
    '¡Bienvenido a la Academia! El Profesor Voxel ya tiene listos los bloques.',
    '¡Hola, explorador! Hoy vamos a pensar con calma y pasárnosla súper bien.',
    '¡Qué alegría tenerte aquí! Escoge una actividad y empezamos a tu ritmo.',
  ]),
  encourage: Object.freeze([
    '¡Tú puedes! Tómate tu tiempo y piensa paso a paso.',
    'Vas muy bien. Cada intento hace tu cerebro más fuerte.',
    'Sin prisa, aquí aprendemos probando y observando.',
    '¡Ánimo! Mira los bloques y confía en lo que ya sabes.',
  ]),
  fastCorrect: Object.freeze([
    '¡Órale, qué rapidez! Lo resolviste de volada.',
    '¡Súper veloz y exacto! Vamos con el que sigue.',
    '¡Wow, directo al blanco! Tu mente anda rapidísima hoy.',
    '¡Excelente y rapidísimo! Sigamos con otro reto.',
  ]),
  effortCorrect: Object.freeze([
    '¡Lo lograste! Pensarlo con calma te llevó a la respuesta.',
    '¡Muy bien hecho! El esfuerzo siempre da frutos.',
    '¡Sí! Paso a paso lo resolviste perfecto.',
    '¡Excelente trabajo! Así se construye el dominio de verdad.',
  ]),
  neutralMiss: Object.freeze([
    'No pasa nada, vamos a mirarlo juntos con calma.',
    'Buen intento. Probemos otra vez paso a paso.',
    'Casi le atinas. Fíjate en la pista y volvemos a intentar.',
    'Equivocarse es parte de aprender. Vamos a revisarlo juntos.',
  ]),
  carry: Object.freeze([
    '¡Llevo 1! Diez unidades se juntan y pasan como 1 decena.',
    '¡Muy bien! Subiste el +1 a la columna de al lado.',
    'Exacto: cuando pasamos de 9, llevamos 1 a la siguiente columna.',
    '¡Imán de llevada! Esas 10 fichas ahora valen 1 en la columna izquierda.',
  ]),
  borrow: Object.freeze([
    'Pedimos 1 prestado a la columna de la izquierda y se vuelve +10 aquí.',
    '¡Bien hecho! Desagrupaste 1 en 10 para poder restar con calma.',
    'Eso es: la columna de al lado presta 1 y esta columna recibe 10.',
    '¡Exacto! Con el préstamo ya alcanzan las fichas para restar.',
  ]),
  sessionClose: Object.freeze([
    '¡Excelente sesión de hoy! Tu cerebro subió de nivel.',
    '¡Muy buen trabajo hoy! Descansa un poco y volvemos cuando quieras.',
    '¡Bravo! Hoy practicaste súper bien y sumaste experiencia real.',
    '¡Sesión completada! Cada día dominas más las matemáticas.',
  ]),
});

// Textos del ciclo de 5 fases para Suma con Llevada (migrados desde tutor/cycle-add-carry.js)
export const ADD_CARRY_PHRASES = Object.freeze({
  play: {
    intro: 'Sin números todavía: agrega fichas amarillas en la caja derecha hasta que aparezca el imán y júntalas.',
    moreTiles: '¡Sigue poniendo fichas amarillas! Cuando juntes diez, aparecerá el imán.',
    readyMagnet: '¡Mira! Ya hay muchas fichas amarillas. Toca el botón del imán para ver qué pasa.',
    firstFuse: '¡Guau! Diez fichas amarillas se convirtieron en una barra azul. Puedes probar otra vez o seguir a Predecir.',
    extraFuse: '¡Otra barra azul nueva! Ya viste cómo se transforman diez fichas en una barra.',
    explode: 'Separaste una barra azul otra vez en diez fichas amarillas.',
  },
  predict: {
    r1Prompt: 'Hay muchas fichas amarillas sueltas. Antes de tocar el imán, ¿qué crees que va a pasar?',
    r1AfterPickMatch: '¡Qué buen ojo! Ahora toca el imán para comprobar tu predicción.',
    r1AfterPickCuriosity: '¡Buena idea para probar! Toca el imán y observa qué pasa de verdad.',
    r1AfterFuse: '¡Comprobado! Diez fichas amarillas se unieron en una barra azul nueva y sobraron fichas.',
    r2Prompt: 'Mira las dos barras azules y todas estas fichas amarillas. Cuando uses el imán, ¿cuántas barras azules habrá en total?',
    r2AfterPickMatch: '¡Buena predicción! Toca el imán para ver cuántas barras quedan.',
    r2AfterPickCuriosity: '¡Vamos a comprobarlo! Toca el imán y cuenta las barras azules.',
    r2AfterFuse: '¡Exacto! Las dos barras que ya tenías más la nueva hacen tres barras azules.',
  },
  name: {
    intro: '¡Ahora le ponemos nombre! Las fichas amarillas son Unidades y las barras azules son Decenas. Toca el Imán y mira qué pasa en la suma 27 + 15.',
    afterFuse: '¡Mira el tablero! Cuando diez Unidades se volvieron una Decena, saltó un más uno arriba de las Decenas. Eso es llevar uno.',
    q1Prompt: 'Ese más uno que saltó arriba de las Decenas, ¿de dónde salió?',
    q1Wrong: 'Fíjate en el imán: las diez Unidades se juntaron para formar una Decena nueva. Intenta la otra opción.',
    q1Right: '¡Sí! Ese más uno representa la Decena nueva que formaron diez Unidades.',
    q2Prompt: 'Y en la suma vertical, ¿por qué columna empezamos siempre?',
    q2Wrong: 'Si empezáramos por Decenas no sabríamos si llega un más uno. Siempre empezamos por la derecha: Unidades.',
    q2Right: '¡Perfecto! Siempre empezamos por Unidades y subimos el más uno a Decenas si pasamos de nueve.',
  },
  paperIntro: {
    title: 'Tip de Papel y Lápiz',
    body: 'Antes de operar: si tienes cuaderno y lápiz cerca, puedes escribir cada suma en papel igual que aquí. Empieza por Unidades y anota tu más uno chiquito arriba de las Decenas.',
    cta: '¡Entendido, vamos a Operar!',
  },
  operate: {
    start: 'Ahora te toca operar en el tablero. Empieza por Unidades y usa «Llevo 1» para subir la llevada a Decenas.',
    missingCol: (colName) => `Te falta escribir el dígito de la columna de ${colName}.`,
    correctNext: '¡Muy bien! Vamos con la siguiente suma.',
    correctFast: '¡Qué rapidez! Vamos con otra suma con llevada.',
    done: '¡Lograste las tres sumas con llevada! Ahora vamos a Automatizar con tarjetas rápidas.',
    twoFailsOffer: 'Dos tropiezos seguidos son una señal para mirarlo con calma. Puedes ver los bloques otra vez, practicar suma sin llevada o intentar con pista aquí.',
    gentleRetry: (hint) => `No pasa nada, vamos paso a paso. ${hint}`,
  },
  automate: {
    intro: 'Última fase: Automatizar. Resuelve cinco tarjetas rápidas para guardar este truco en tu memoria.',
    askCard: (q) => `¿Cuánto es ${q.replace('+', 'más')}?`,
    cardRight: (box) => `¡Excelente! Esa tarjeta subió a la Caja ${box}.`,
    cardRetry: (q, ans) => `Era ${ans}. La dejamos en Caja 1 para recordarla pronto.`,
    done: '¡Completaste las cinco fases de Suma con Llevada! Ya entiendes y dominas el canje.',
  },
});

// Textos del ciclo de 5 fases para Resta con Préstamo (sub_borrow_1)
export const SUB_BORROW_PHRASES = Object.freeze({
  play: {
    intro: 'Sin números todavía: mira las barras azules y las fichas amarillas. Toca el botón de separar en una barra azul para ver qué pasa.',
    firstExplode: '¡Guau! Una barra azul se separó en diez fichas amarillas sueltas. Puedes separar otra barra o seguir a Predecir.',
    extraExplode: '¡Otra barra azul desarmada en diez fichas! Así conseguimos más fichas sueltas cuando nos faltan.',
    fuse: '¡Mira! Volviste a juntar diez fichas amarillas en una barra azul.',
  },
  predict: {
    r1Prompt: 'Tienes dos barras azules y tres fichas amarillas. Si separas una barra azul, ¿qué crees que va a pasar?',
    r1AfterPickMatch: '¡Qué buen ojo! Ahora toca el botón de separar para comprobar tu predicción.',
    r1AfterPickCuriosity: '¡Buena idea para probar! Toca el botón de separar y observa qué pasa de verdad.',
    r1AfterExplode: '¡Comprobado! Una barra azul se convirtió en diez fichas amarillas, así que ahora hay más fichas sueltas y una barra menos.',
    r2Prompt: 'Ahora hay cuatro barras azules y una ficha amarilla. Si separas una barra azul, ¿cuántas barras azules quedarán?',
    r2AfterPickMatch: '¡Buena predicción! Toca separar para contar cuántas barras azules quedan.',
    r2AfterPickCuriosity: '¡Vamos a comprobarlo! Toca separar y cuenta las barras azules que quedaron.',
    r2AfterExplode: '¡Exacto! Tenías cuatro barras azules, prestaste una para hacer diez fichas y quedaron tres barras azules.',
  },
  name: {
    intro: '¡Ahora le ponemos nombre! En 42 menos 17 tenemos 2 Unidades y queremos quitar 7. Toca Desagrupar 1D a 10U y mira qué cambia en la resta.',
    afterExplode: '¡Mira el tablero! Al desagrupar una Decena en diez Unidades, las Decenas bajaron uno y las Unidades recibieron más diez: de 2 subieron a 12. Eso es pedir prestado.',
    q1Prompt: 'Cuando pedimos 1 prestado a las Decenas, ¿cuánto recibe la columna de Unidades?',
    q1Wrong: 'Recuerda los bloques: cada barra azul de una Decena se rompe en diez fichas amarillas. Intenta la otra opción.',
    q1Right: '¡Sí! Una Decena prestada siempre vale diez Unidades nuevas.',
    q2Prompt: 'Y a la columna de Decenas que prestó una barra, ¿qué le pasa?',
    q2Wrong: 'Como le pasó una barra azul a las Unidades, ya tiene una barra menos en Decenas. Prueba la otra opción.',
    q2Right: '¡Perfecto! Siempre anotamos menos uno en Decenas y más diez en Unidades.',
  },
  paperIntro: {
    title: 'Tip de Papel y Lápiz',
    body: 'Antes de operar: si tienes cuaderno y lápiz cerca, puedes escribir cada resta en papel igual que aquí. Cuando arriba no alcance, tacha la Decena para bajarla uno y súmale diez a las Unidades.',
    cta: '¡Entendido, vamos a Operar!',
  },
  operate: {
    start: 'Ahora te toca operar en el tablero. Empieza por Unidades y usa «Pedir 1 prestado» cuando el número de arriba sea menor.',
    missingCol: (colName) => `Te falta escribir el dígito de la columna de ${colName}.`,
    correctNext: '¡Muy bien! Vamos con la siguiente resta.',
    correctFast: '¡Qué rapidez! Vamos con otra resta con préstamo.',
    done: '¡Lograste las tres restas con préstamo! Ahora vamos a Automatizar con tarjetas rápidas.',
    twoFailsOffer: 'Dos tropiezos seguidos son una señal para mirarlo con calma. Puedes ver los bloques otra vez, practicar resta sin préstamo o intentar con pista aquí.',
    gentleRetry: (hint) => `No pasa nada, vamos paso a paso. ${hint}`,
  },
  automate: {
    intro: 'Última fase: Automatizar. Resuelve cinco tarjetas rápidas para guardar este truco en tu memoria.',
    askCard: (q) => `¿Cuánto es ${String(q).replace(/[−-]/g, 'menos')}?`,
    cardRight: (box) => `¡Excelente! Esa tarjeta subió a la Caja ${box}.`,
    cardRetry: (q, ans) => `Era ${ans}. La dejamos en Caja 1 para recordarla pronto.`,
    done: '¡Completaste las cinco fases de Resta con Préstamo! Ya entiendes y dominas desagrupar decenas.',
  },
});

export class PhraseRotator {
  constructor(pools = PHRASE_POOLS, opts = {}) {
    this.pools = pools;
    this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    this._lastIndex = Object.create(null);
    this._bags = Object.create(null);
  }

  _refillBag(category, len) {
    const indices = Array.from({ length: len }, (_, i) => i);
    // Barajado Fisher-Yates
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }
    // Garantiza que el primer elemento de la nueva bolsa NO repita el último emitido
    const last = this._lastIndex[category];
    if (len > 1 && last !== undefined && indices[0] === last) {
      const swapWith = indices.length - 1;
      const tmp = indices[0];
      indices[0] = indices[swapWith];
      indices[swapWith] = tmp;
    }
    this._bags[category] = indices;
  }

  pick(category) {
    const pool = this.pools[category];
    if (!Array.isArray(pool) || pool.length === 0) return '';
    if (pool.length === 1) {
      this._lastIndex[category] = 0;
      return pool[0];
    }
    if (!this._bags[category] || this._bags[category].length === 0) {
      this._refillBag(category, pool.length);
    }
    let idx = this._bags[category].shift();
    if (idx === this._lastIndex[category] && this._bags[category].length > 0) {
      const alt = this._bags[category].shift();
      this._bags[category].push(idx);
      idx = alt;
    }
    this._lastIndex[category] = idx;
    return pool[idx];
  }

  reset() {
    this._lastIndex = Object.create(null);
    this._bags = Object.create(null);
  }
}

export const defaultRotator = new PhraseRotator(PHRASE_POOLS);

export function pickPhrase(category) {
  return defaultRotator.pick(category);
}
