import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PHRASE_POOLS,
  PhraseRotator,
  ADD_CARRY_PHRASES,
  PROF_FRIENDLY_GREETING,
  getProfesorFriendlyGreeting,
} from '../tutor/phrases.js';

test('PhraseRotator rota todas las categorías en es-MX sin repetir consecutivamente', () => {
  const expectedCategories = [
    'welcome',
    'encourage',
    'fastCorrect',
    'effortCorrect',
    'neutralMiss',
    'carry',
    'borrow',
    'sessionClose',
  ];

  const rotator = new PhraseRotator(PHRASE_POOLS);
  for (const cat of expectedCategories) {
    assert.ok(Array.isArray(PHRASE_POOLS[cat]) && PHRASE_POOLS[cat].length >= 3, `categoría ${cat} debe tener >=3 frases`);
    let prev = null;
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      const next = rotator.pick(cat);
      assert.ok(typeof next === 'string' && next.length > 5);
      assert.notEqual(next, prev, `no debe repetir consecutivamente en categoría ${cat}`);
      prev = next;
      seen.add(next);
    }
    assert.equal(seen.size, PHRASE_POOLS[cat].length, `debe cubrir todas las frases de ${cat}`);
  }
});

test('ADD_CARRY_PHRASES y PROF_FRIENDLY_GREETING migrados a tutor/phrases.js conservando su significado', () => {
  assert.equal(getProfesorFriendlyGreeting(), PROF_FRIENDLY_GREETING);
  assert.match(PROF_FRIENDLY_GREETING, /Profesor Voxel/);
  assert.match(PROF_FRIENDLY_GREETING, /cuadernos amarillos/);

  assert.ok(ADD_CARRY_PHRASES.play.intro.includes('fichas amarillas'));
  assert.ok(ADD_CARRY_PHRASES.predict.r1Prompt.includes('imán'));
  assert.ok(ADD_CARRY_PHRASES.name.intro.includes('27 + 15'));
  assert.ok(ADD_CARRY_PHRASES.paperIntro.body.includes('cuaderno y lápiz'));
  assert.ok(ADD_CARRY_PHRASES.operate.twoFailsOffer.includes('bloques'));
  assert.ok(ADD_CARRY_PHRASES.automate.done.includes('Suma con Llevada'));
});

test('selectSpanishVoice prioriza es-MX con respaldo es-419 → es-US → es-ES → otro español', async () => {
  const { selectSpanishVoice, normalizeVoiceRate, VOICE_RATES } = await import('../tutor/feedback.js');

  assert.deepEqual(VOICE_RATES, [0.8, 1.0, 1.15]);
  assert.equal(normalizeVoiceRate(0.8), 0.8);
  assert.equal(normalizeVoiceRate(1.15), 1.15);
  assert.equal(normalizeVoiceRate('invalid'), 1.0);

  // 1) Prefiere es-MX sobre todas las demás
  const vAll = [
    { name: 'ES', lang: 'es-ES' },
    { name: 'US', lang: 'es-US' },
    { name: '419', lang: 'es-419' },
    { name: 'MX', lang: 'es-MX' },
  ];
  assert.equal(selectSpanishVoice(vAll).name, 'MX');

  // 2) Sin es-MX → cae en es-419
  assert.equal(selectSpanishVoice(vAll.slice(0, 3)).name, '419');

  // 3) Sin es-MX ni es-419 → cae en es-US
  assert.equal(selectSpanishVoice(vAll.slice(0, 2)).name, 'US');

  // 4) Solo es-ES → cae en es-ES
  assert.equal(selectSpanishVoice(vAll.slice(0, 1)).name, 'ES');

  // 5) Otro español genérico (es-AR) → funciona como último respaldo
  assert.equal(selectSpanishVoice([{ name: 'EN', lang: 'en-US' }, { name: 'AR', lang: 'es-AR' }]).name, 'AR');

  // 6) Sin voces en español → null seguro
  assert.equal(selectSpanishVoice([{ name: 'EN', lang: 'en-US' }]), null);
});

test('Ajustes de velocidad de voz, lectura de opciones y tipografía extra-legible persisten tras recargar', async () => {
  const { AdaptiveEngine } = await import('../tutor/engine.js');
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };

  const eng1 = new AdaptiveEngine(storage);
  assert.equal(eng1.state.voiceRate, 1.0);
  assert.equal(eng1.state.readChoices, false);
  assert.equal(eng1.state.dyslexiaFont, false);

  eng1.setVoiceRate(0.8);
  eng1.setReadChoices(true);
  eng1.setDyslexiaFont(true);

  const eng2 = new AdaptiveEngine(storage);
  assert.equal(eng2.state.voiceRate, 0.8);
  assert.equal(eng2.state.readChoices, true);
  assert.equal(eng2.state.dyslexiaFont, true);
});

test('Ítem 4 (caché de voces): voiceschanged precarga es-MX antes de la primera locución y getSelectedVoiceInfo la expone', async () => {
  const {
    initVoiceCache,
    getSelectedVoiceInfo,
    speakText,
    _resetVoiceCacheForTest,
  } = await import('../tutor/feedback.js');

  _resetVoiceCacheForTest();

  let currentVoices = [];
  const listeners = new Map();
  const spoken = [];
  const fakeSynth = {
    getVoices: () => currentVoices,
    addEventListener: (ev, fn) => { listeners.set(ev, fn); },
    cancel: () => {},
    speak: (u) => { spoken.push(u); },
  };
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.voice = null;
    }
  }

  // 1) Al cargar, Chrome/Android/iPad suelen devolver [] inicialmente
  assert.equal(initVoiceCache(fakeSynth), true);
  assert.equal(getSelectedVoiceInfo(fakeSynth).name, null);
  assert.equal(typeof listeners.get('voiceschanged'), 'function');

  // 2) Llega el evento voiceschanged antes de hablar por primera vez
  currentVoices = [
    { name: 'Google español', lang: 'es-ES' },
    { name: 'Paulina', lang: 'es-MX' },
  ];
  listeners.get('voiceschanged')();

  // Incluso si getVoices volviera a regresar [] momentáneamente, el caché conserva Paulina (es-MX)
  currentVoices = [];
  const info = getSelectedVoiceInfo(fakeSynth);
  assert.equal(info.name, 'Paulina');
  assert.equal(info.lang, 'es-MX');
  assert.equal(info.voiceCount, 2);
  assert.equal(info.supported, true);

  // 3) La primera frase hablada ya selecciona es-MX desde el caché
  speakText('¡Hola! Vamos a sumar.', true, { synth: fakeSynth, UtteranceCtor: FakeUtterance });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].voice?.name, 'Paulina');
  assert.equal(spoken[0].lang, 'es-MX');

  _resetVoiceCacheForTest();
});


