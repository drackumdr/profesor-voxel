// Retroalimentación visual suave (200–350ms), audio WebAudio unificado con respaldo seguro, voz en español y Avatar Profesor Voxel

let fallbackCtx = null;

function resumeAudioSafely(ctx) {
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      const p = ctx.resume?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (_) {}
}

function getLocalFallbackCtx() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!fallbackCtx || fallbackCtx.state === 'closed') {
      fallbackCtx = new AC();
    }
    resumeAudioSafely(fallbackCtx);
    return fallbackCtx;
  } catch (_) {
    return null;
  }
}

export function getSharedAudioContext() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  // 1) Reutilizar o crear el AudioContext unificado compartido entre el mundo 3D y la Academia
  try {
    let shared = window.__MathCraftAudioCtx;
    if (shared && shared.state !== 'closed') {
      resumeAudioSafely(shared);
      return shared;
    }
    if (AC) {
      shared = new AC();
      window.__MathCraftAudioCtx = shared;
      resumeAudioSafely(shared);
      return shared;
    }
  } catch (_) {
    // Respaldo seguro: si la unificación falla, usar el contexto local independiente
  }
  return getLocalFallbackCtx();
}

export function unlockSharedAudio() {
  if (typeof window === 'undefined') return;
  try {
    if (window.__MathCraftAudioCtx && window.__MathCraftAudioCtx.state !== 'closed') {
      resumeAudioSafely(window.__MathCraftAudioCtx);
    }
  } catch (_) {}
  if (fallbackCtx && fallbackCtx.state !== 'closed') {
    resumeAudioSafely(fallbackCtx);
  }
}

export function _resetAudioFallbackForTest() {
  fallbackCtx = null;
}

if (typeof window !== 'undefined') {
  window.MathCraftAudio = {
    getContext: getSharedAudioContext,
    unlock: unlockSharedAudio,
  };
  // Desbloqueo suave para Safari/iOS tras gestos del usuario o al volver de segundo plano
  const onGesture = () => unlockSharedAudio();
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('touchend', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
}

function scheduleToneOn(ctx, notes, type, vol, dur) {
  const now = ctx.currentTime;
  notes.forEach((midi, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    gain.gain.setValueAtTime(0.0001, now + i * dur);
    gain.gain.exponentialRampToValueAtTime(vol, now + i * dur + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (i + 1) * dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * dur);
    osc.stop(now + (i + 1) * dur + 0.02);
  });
}

export function playTone(notes, type = 'triangle', vol = 0.09, dur = 0.09) {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  try {
    scheduleToneOn(ctx, notes, type, vol, dur);
  } catch (_) {
    // Respaldo seguro: si el contexto compartido falla, reintentar con contexto local independiente
    try {
      const local = getLocalFallbackCtx();
      if (local && local !== ctx) scheduleToneOn(local, notes, type, vol, dur);
    } catch (_) {}
  }
}

export const sfxSuccess = () => playTone([64, 68, 71, 76], 'triangle', 0.08, 0.07);
export const sfxStep    = () => playTone([60, 67], 'sine', 0.06, 0.06);
export const sfxNeutral = () => playTone([50, 48], 'sine', 0.05, 0.09); // neutro, sin castigo estridente
export const sfxMagnet  = () => playTone([57, 64, 69, 76], 'sine', 0.08, 0.055);
export const sfxSlice   = () => playTone([74, 67], 'triangle', 0.06, 0.045);
export const sfxLevelUp = () => playTone([60, 64, 67, 72, 76], 'triangle', 0.09, 0.08);

// Voz amigable en español (Web Speech API) con prioridad es-MX → es-419 → es-US → es-ES
export const VOICE_RATES = Object.freeze([0.8, 1.0, 1.15]);
export const VOICE_LANG_PRIORITY = Object.freeze(['es-mx', 'es-419', 'es-us', 'es-es']);

const speechConfig = {
  rate: 1.0,
  readChoices: false,
};

export function normalizeVoiceRate(rate) {
  const num = Number(rate);
  if (!Number.isFinite(num)) return 1.0;
  let best = VOICE_RATES[1];
  let bestDiff = Math.abs(num - best);
  for (const r of VOICE_RATES) {
    const diff = Math.abs(num - r);
    if (diff < bestDiff) {
      best = r;
      bestDiff = diff;
    }
  }
  return best;
}

export function configureSpeech(partial = {}) {
  if (partial.rate !== undefined) speechConfig.rate = normalizeVoiceRate(partial.rate);
  if (partial.readChoices !== undefined) speechConfig.readChoices = Boolean(partial.readChoices);
  return { ...speechConfig };
}

export function getSpeechConfig() {
  return { ...speechConfig };
}

export function selectSpanishVoice(voices = []) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const normalized = voices
    .filter(v => v && typeof v.lang === 'string')
    .map(v => ({ voice: v, lang: v.lang.toLowerCase().replace(/_/g, '-') }));

  for (const pref of VOICE_LANG_PRIORITY) {
    const exact = normalized.find(x => x.lang === pref || x.lang.startsWith(`${pref}-`));
    if (exact) return exact.voice;
  }
  const anyEs = normalized.find(x => x.lang === 'es' || x.lang.startsWith('es-'));
  return anyEs ? anyEs.voice : null;
}

let cachedVoices = [];
let selectedVoiceCache = null;
let voiceListenerSynth = null;

function getDefaultSynth() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
    return window.speechSynthesis;
  }
  return null;
}

export function refreshVoicesCache(synth = getDefaultSynth()) {
  if (!synth || typeof synth.getVoices !== 'function') {
    return cachedVoices;
  }
  try {
    const list = synth.getVoices();
    if (Array.isArray(list) && list.length > 0) {
      cachedVoices = list.slice();
      selectedVoiceCache = selectSpanishVoice(cachedVoices);
    }
  } catch (_) {}
  return cachedVoices;
}

export function initVoiceCache(synth = getDefaultSynth()) {
  if (!synth) return false;
  refreshVoicesCache(synth);
  if (voiceListenerSynth === synth) return true;
  const onVoicesChanged = () => {
    refreshVoicesCache(synth);
  };
  try {
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', onVoicesChanged);
    } else {
      synth.onvoiceschanged = onVoicesChanged;
    }
    voiceListenerSynth = synth;
    return true;
  } catch (_) {
    return false;
  }
}

export function getSelectedVoiceInfo(synth = getDefaultSynth()) {
  const voices = refreshVoicesCache(synth);
  const chosen = selectSpanishVoice(voices) || selectedVoiceCache;
  if (chosen) selectedVoiceCache = chosen;
  return {
    name: chosen?.name || null,
    lang: chosen?.lang || null,
    voiceCount: voices.length,
    supported: Boolean(synth),
  };
}

export function _resetVoiceCacheForTest() {
  cachedVoices = [];
  selectedVoiceCache = null;
  voiceListenerSynth = null;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  initVoiceCache(window.speechSynthesis);
}

export function speakText(text, enabled = true, opts = {}) {
  const synth = opts.synth || getDefaultSynth();
  if (!enabled || !synth) return;
  try {
    synth.cancel();
    if (!text) return;
    const clean = String(text).replace(/<[^>]+>/g, '').replace(/[·•]/g, ', ');
    const UtteranceCtor = opts.UtteranceCtor || (typeof SpeechSynthesisUtterance !== 'undefined' ? SpeechSynthesisUtterance : null);
    if (!UtteranceCtor) return;
    const u = new UtteranceCtor(clean);
    const voices = refreshVoicesCache(synth);
    const esVoice = selectSpanishVoice(voices) || selectedVoiceCache;
    if (esVoice) selectedVoiceCache = esVoice;
    u.lang = esVoice?.lang || 'es-MX';
    u.rate = normalizeVoiceRate(opts.rate !== undefined ? opts.rate : speechConfig.rate);
    u.pitch = 1.06;
    if (esVoice) u.voice = esVoice;
    synth.speak(u);
  } catch (_) {}
}

export function stopSpeech() {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch (_) {}
}

// Explosión suave de partículas (280–360ms, solo transform + opacity)
export function spawnParticles(anchorEl, color = '#4ade80', count = 14) {
  if (!anchorEl) return;
  const rect = anchorEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const palette = [color, '#facc15', '#38bdf8', '#ffffff'];

  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'mt-particle';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const dist = 34 + Math.random() * 44;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 10;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.background = palette[i % palette.length];
    p.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    p.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 380);
  }
}

// Mapa de expresiones canónicas de Profesor Voxel + alias heredados de "Profe Bit"
export const AVATAR_EXPRESSIONS = ['explica', 'anima', 'piensa', 'celebra'];
export const AVATAR_ALIASES = {
  explica: 'explica',
  anima: 'anima',
  piensa: 'piensa',
  celebra: 'celebra',
  // Alias heredados de Profe Bit para no romper llamadas existentes
  neutral: 'explica',
  animado: 'anima',
  feliz: 'anima',
  pensando: 'piensa',
  celebrando: 'celebra',
};

export function resolveAvatarExpression(mood = 'explica') {
  const key = String(mood || '').toLowerCase().trim();
  return AVATAR_ALIASES[key] || 'explica';
}

// Avatar unificado "Profesor Voxel" amistoso (explica | anima | piensa | celebra)
export function renderTutorAvatar(mood = 'anima', size = 64) {
  const expr = resolveAvatarExpression(mood);
  const accent =
    expr === 'celebra' ? '#facc15' :
    expr === 'anima'   ? '#4ade80' :
    expr === 'piensa'  ? '#fbbf24' :
    '#38bdf8';

  const brows =
    expr === 'piensa'
      ? `<rect x="18" y="21" width="9" height="2.4" rx="1" fill="#4a3222"/>
         <rect x="37" y="19" width="9" height="2.4" rx="1" fill="#4a3222" transform="rotate(-8 41 20)"/>`
      : expr === 'anima' || expr === 'celebra'
      ? `<rect x="18" y="20" width="9" height="2.4" rx="1" fill="#4a3222"/>
         <rect x="37" y="20" width="9" height="2.4" rx="1" fill="#4a3222"/>`
      : `<rect x="18" y="21" width="9" height="2.2" rx="1" fill="#4a3222"/>
         <rect x="37" y="21" width="9" height="2.2" rx="1" fill="#4a3222"/>`;

  const eyes =
    expr === 'celebra'
      ? `<path d="M20 30 Q23.5 25.5 27 30" fill="none" stroke="#1e293b" stroke-width="2.6" stroke-linecap="round"/>
         <path d="M37 30 Q40.5 25.5 44 30" fill="none" stroke="#1e293b" stroke-width="2.6" stroke-linecap="round"/>`
      : expr === 'piensa'
      ? `<rect x="22" y="27" width="4.2" height="4.2" rx="1" fill="#1e293b"/>
         <rect x="39" y="26.5" width="4.2" height="4.2" rx="1" fill="#1e293b"/>
         <rect x="24.5" y="27.5" width="1.4" height="1.4" fill="#ffffff"/>
         <rect x="41.5" y="27" width="1.4" height="1.4" fill="#ffffff"/>`
      : `<rect x="21" y="27.5" width="4.5" height="4.5" rx="1" fill="#1e293b"/>
         <rect x="38.5" y="27.5" width="4.5" height="4.5" rx="1" fill="#1e293b"/>
         <rect x="23.5" y="28" width="1.6" height="1.6" fill="#ffffff"/>
         <rect x="41" y="28" width="1.6" height="1.6" fill="#ffffff"/>`;

  const cheeks =
    expr === 'anima' || expr === 'celebra'
      ? `<rect x="15" y="34" width="5" height="3" rx="1.2" fill="#f472b6" opacity="0.48"/>
         <rect x="44" y="34" width="5" height="3" rx="1.2" fill="#f472b6" opacity="0.48"/>`
      : '';

  const mouth =
    expr === 'celebra'
      ? `<path d="M25 38 Q32 46 39 38 Z" fill="#b91c1c"/>
         <path d="M26.5 38.5 Q32 42 37.5 38.5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>`
      : expr === 'anima'
      ? `<path d="M25 39 Q32 45 39 39" fill="none" stroke="#7c2d12" stroke-width="2.6" stroke-linecap="round"/>`
      : expr === 'piensa'
      ? `<path d="M28 41 Q32 39.5 36 41" fill="none" stroke="#7c2d12" stroke-width="2.4" stroke-linecap="round"/>`
      : `<path d="M26 39.5 Q32 43 38 39.5" fill="none" stroke="#7c2d12" stroke-width="2.4" stroke-linecap="round"/>
         <rect x="30" y="40.5" width="4" height="2" rx="1" fill="#9a3412" opacity="0.55"/>`;

  const badge =
    expr === 'celebra'
      ? `<rect x="6" y="7" width="5" height="5" rx="1" fill="#facc15"/>
         <rect x="53" y="8" width="4.5" height="4.5" rx="1" fill="#4ade80"/>
         <rect x="50" y="3" width="3.5" height="3.5" rx="0.8" fill="#38bdf8"/>`
      : expr === 'piensa'
      ? `<rect x="50" y="6" width="10" height="10" rx="3" fill="#0f172a" stroke="#fbbf24" stroke-width="1.6"/>
         <text x="55" y="13.8" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fbbf24" font-family="monospace">?</text>`
      : expr === 'explica'
      ? `<rect x="50" y="7" width="10" height="9" rx="2.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
         <line x1="52.5" y1="10.5" x2="57.5" y2="10.5" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round"/>
         <line x1="52.5" y1="13.5" x2="56" y2="13.5" stroke="#7dd3fc" stroke-width="1.5" stroke-linecap="round"/>`
      : '';

  return `
    <div class="mt-avatar mt-mood-${mood} mt-expr-${expr}" data-expr="${expr}" style="width:${size}px;height:${size}px" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="${size}" height="${size}">
        <!-- Fondo marco voxel suave -->
        <rect x="4" y="4" width="56" height="56" rx="12" fill="#0f172a" stroke="${accent}" stroke-width="2.2"/>
        <!-- Suéter verde de Profesor Voxel + cuello blanco + corbatín -->
        <rect x="14" y="47" width="36" height="12" rx="4" fill="#15803d"/>
        <polygon points="26,47 32,53 38,47" fill="#f8fafc"/>
        <rect x="29" y="51" width="6" height="3.5" rx="1" fill="${accent}"/>
        <!-- Orejas voxel -->
        <rect x="10" y="27" width="4" height="8" rx="1.5" fill="#e6b082"/>
        <rect x="50" y="27" width="4" height="8" rx="1.5" fill="#e6b082"/>
        <!-- Cabeza voxel amistosa -->
        <rect x="13" y="14" width="38" height="34" rx="7" fill="#f6c99e"/>
        <rect x="13" y="43" width="38" height="5" rx="3" fill="#e6b082" opacity="0.55"/>
        <!-- Cabello voxel + mechón simpático -->
        <path d="M13 20 C13 13 18 10 32 10 C46 10 51 13 51 20 L51 22 L46 19 L39 21 L32 18 L24 21 L18 19 L13 22 Z" fill="#4a3222"/>
        <rect x="29" y="7" width="6" height="4" rx="1.5" fill="#4a3222"/>
        <!-- Lentes cuadrados amistosos -->
        <rect x="16.5" y="24" width="13" height="11" rx="3" fill="#e0f2fe" fill-opacity="0.38" stroke="#1e293b" stroke-width="2"/>
        <rect x="34.5" y="24" width="13" height="11" rx="3" fill="#e0f2fe" fill-opacity="0.38" stroke="#1e293b" stroke-width="2"/>
        <line x1="29.5" y1="29" x2="34.5" y2="29" stroke="#1e293b" stroke-width="2"/>
        ${brows}
        ${eyes}
        ${cheeks}
        ${mouth}
        ${badge}
      </svg>
    </div>
  `;
}
