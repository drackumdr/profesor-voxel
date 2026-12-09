// Motor de Dominio Adaptativo, Maestría Infinita ★, Misiones Infinitas y Cajas de Leitner

import { SKILLS, SKILL_MAP, BRANCHES, ri, pick } from './skills.js';

export const STORAGE_KEY = 'mathcraft_adaptive_v1';
export const BACKUP_KEY = 'mathcraft_adaptive_v1_backup';
export const LEGACY_HIGHSCORE_KEYS = ['mathcraft_arcade_scores', 'mathcraft_high_scores'];
export const SCHEMA_VERSION = 3;

export const NON_MASTERY_MODES = new Set(['arcade', 'playground', 'play', 'predict', 'name']);

function toSafeScore(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function mergeHighScores(defaultScores, parsedScores, storage = null) {
  const merged = {};
  for (const [k, v] of Object.entries(defaultScores || {})) {
    merged[k] = toSafeScore(v);
  }
  const applyBag = (bag) => {
    if (!bag || typeof bag !== 'object') return;
    for (const [k, v] of Object.entries(bag)) {
      const safe = toSafeScore(v);
      merged[k] = Math.max(merged[k] || 0, safe);
    }
  };
  applyBag(parsedScores);
  if (storage) {
    for (const legacyKey of LEGACY_HIGHSCORE_KEYS) {
      try {
        const raw = storage.getItem(legacyKey);
        if (raw) applyBag(JSON.parse(raw));
      } catch (_) {}
    }
  }
  return merged;
}

export const LEITNER_INTERVALS_MS = [
  0,                  // Caja 1: inmediato
  2 * 60 * 1000,      // Caja 2: 2 minutos
  10 * 60 * 1000,     // Caja 3: 10 minutos
  24 * 60 * 60 * 1000,// Caja 4: 1 día
  72 * 60 * 60 * 1000,// Caja 5: 3 días
];

function createDefaultSkillState() {
  return {
    mastery: 0,           // 0..1
    endlessTier: 0,       // sube a ★1, ★2, ★3… tras llegar al 100%
    attempts: 0,
    correct: 0,
    streak: 0,
    recent: [],           // últimas 5 respuestas { ok, ms, hints, ts }
    phaseDone: { show: false, guided: false, solo: false, challenge: false },
    placed: false,        // ubicada por diagnóstico inicial (0% dominio, sin estrellas)
    stuckCount: 0,
    lastPracticed: 0,
    lastPrompt: '',
  };
}

function buildInitialFlashcards() {
  const cards = [];
  for (let a = 2; a <= 8; a++) cards.push({ id: `m10_${a}`, skillId: 'make_10', q: `${a} + ? = 10`, a: 10 - a, box: 1, nextDue: 0, seen: 0, ok: 0 });
  [[7, 8], [8, 6], [9, 7], [6, 7], [9, 8], [7, 5], [8, 5], [9, 6]].forEach(([x, y]) => {
    cards.push({ id: `add_${x}_${y}`, skillId: 'add_basic', q: `${x} + ${y}`, a: x + y, box: 1, nextDue: 0, seen: 0, ok: 0 });
  });
  [[7, 7], [8, 8], [9, 9], [12, 12], [24, 9], [37, 9], [45, 19], [58, 9]].forEach(([x, y]) => {
    cards.push({ id: `ment_${x}_${y}`, skillId: y === 9 || y === 19 ? 'mental_comp' : 'mental_doubles', q: `${x} + ${y}`, a: x + y, box: 1, nextDue: 0, seen: 0, ok: 0 });
  });
  [[3, 4], [4, 6], [6, 7], [7, 8], [8, 9], [6, 8], [7, 7], [9, 6], [5, 7], [4, 8]].forEach(([x, y]) => {
    cards.push({ id: `mul_${x}_${y}`, skillId: y >= 7 ? 'mul_7_8_9' : 'mul_3_4_6', q: `${x} × ${y}`, a: x * y, box: 1, nextDue: 0, seen: 0, ok: 0 });
  });
  [[24, 6], [36, 4], [42, 7], [56, 8], [63, 9], [48, 6]].forEach(([x, y]) => {
    cards.push({ id: `div_${x}_${y}`, skillId: 'div_facts', q: `${x} ÷ ${y}`, a: x / y, box: 1, nextDue: 0, seen: 0, ok: 0 });
  });
  return cards;
}

const MISSION_TEMPLATES = [
  { kind: 'solve',      target: 5, label: 'Resuelve 5 ejercicios adaptativos',      reward: 8 },
  { kind: 'streak',     target: 4, label: 'Consigue una racha de 4 sin fallos',     reward: 10 },
  { kind: 'minigame',   target: 3, label: 'Completa 3 rondas en cualquier minijuego', reward: 9 },
  { kind: 'flashcard',  target: 5, label: 'Acierta 5 flashcards Leitner',           reward: 9 },
  { kind: 'world_3d',   target: 3, label: 'Resuelve 3 cuadernos en el mundo 3D',    reward: 12 },
  { kind: 'magnet',     target: 2, label: 'Usa el Imán de Canje 10→1 dos veces',    reward: 10 },
];

function createEndlessMissions(completedCount = 0) {
  const scale = 1 + Math.floor(completedCount / 6);
  const picked = [];
  const pool = MISSION_TEMPLATES.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  for (const tpl of pool) {
    const tgt = tpl.kind === 'streak' ? Math.min(8, tpl.target + scale - 1) : tpl.target * scale;
    picked.push({
      id: `${tpl.kind}_${Date.now()}_${ri(100, 999)}`,
      kind: tpl.kind,
      label: tpl.label.replace(/\d+/, String(tgt)),
      target: tgt,
      progress: 0,
      reward: tpl.reward + (scale - 1) * 4,
    });
  }
  return picked;
}

export function createDefaultState() {
  const skills = {};
  for (const s of SKILLS) skills[s.id] = createDefaultSkillState();
  return {
    version: SCHEMA_VERSION,
    adaptiveIn3D: true,
    friendly3D: true,
    voiceEnabled: true,
    voiceRate: 1.0,
    readChoices: false,
    dyslexiaFont: false,
    diagnosticDone: false,
    sessionMinutes: 5,
    totalSeconds: 0,
    totalSolved: 0,
    totalCorrect: 0,
    bestStreak: 0,
    currentStreak: 0,
    crystals: 0,
    worldNotebooksCount: 0,
    missionsDone: 0,
    missions: createEndlessMissions(0),
    highScores: { place_value: 0, race: 0, array_grid: 0, flashcards: 0, fraction_cut: 0, projectile: 0 },
    skills,
    leitner: buildInitialFlashcards(),
    history: [],
    sessions: [],
  };
}

export class AdaptiveEngine {
  constructor(storage = null) {
    this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.state = this.load();
    this.listeners = new Set();
  }

  load() {
    try {
      const raw = this.storage ? this.storage.getItem(STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const prevVersion = Number(parsed?.version) || 1;
        const needsMigration = prevVersion < SCHEMA_VERSION;

        // Respaldo automático único antes de migrar el esquema (nunca se sobrescribe si ya existe)
        if (needsMigration && this.storage) {
          try {
            if (!this.storage.getItem(BACKUP_KEY)) {
              this.storage.setItem(BACKUP_KEY, raw);
            }
          } catch (_) {}
        }

        const def = createDefaultState();
        const merged = {
          ...def,
          ...parsed,
          version: SCHEMA_VERSION,
          highScores: mergeHighScores(def.highScores, parsed.highScores, this.storage),
          skills: { ...def.skills },
        };
        for (const s of SKILLS) {
          const prevSkill = parsed.skills?.[s.id] || {};
          merged.skills[s.id] = {
            ...createDefaultSkillState(),
            ...prevSkill,
            placed: Boolean(prevSkill.placed),
            phaseDone: {
              ...createDefaultSkillState().phaseDone,
              ...(prevSkill.phaseDone || {}),
            },
          };
        }
        if (!Array.isArray(merged.leitner) || merged.leitner.length < 10) {
          merged.leitner = buildInitialFlashcards();
        }
        if (!Array.isArray(merged.missions) || merged.missions.length === 0) {
          merged.missions = createEndlessMissions(merged.missionsDone || 0);
        }

        if (needsMigration && this.storage) {
          try {
            this.storage.setItem(STORAGE_KEY, JSON.stringify(merged));
          } catch (_) {}
        }
        return merged;
      }
    } catch (_) {}
    const fresh = createDefaultState();
    fresh.highScores = mergeHighScores(fresh.highScores, null, this.storage);
    return fresh;
  }

  save() {
    try {
      if (this.storage) {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch (_) {}
    this.listeners.forEach(fn => fn(this.state));
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  isFriendly3D() {
    return this.state.friendly3D !== false;
  }

  setFriendly3D(enabled) {
    this.state.friendly3D = Boolean(enabled);
    this.save();
    return this.state.friendly3D;
  }

  setVoiceRate(rate) {
    const allowed = [0.8, 1.0, 1.15];
    const num = Number(rate);
    let chosen = 1.0;
    if (Number.isFinite(num)) {
      chosen = allowed.reduce((best, r) => (Math.abs(num - r) < Math.abs(num - best) ? r : best), 1.0);
    }
    this.state.voiceRate = chosen;
    this.save();
    return chosen;
  }

  setReadChoices(enabled) {
    this.state.readChoices = Boolean(enabled);
    this.save();
    return this.state.readChoices;
  }

  setDyslexiaFont(enabled) {
    this.state.dyslexiaFont = Boolean(enabled);
    this.save();
    return this.state.dyslexiaFont;
  }

  resetAll() {
    this.state = createDefaultState();
    this.save();
  }

  getSkillState(skillId) {
    return this.state.skills[skillId] || createDefaultSkillState();
  }

  isUnlocked(skillId) {
    const def = SKILL_MAP[skillId];
    if (!def) return false;
    if (!def.prereqs || def.prereqs.length === 0) return true;
    // Decisión pedagógica: `placed` (habilidad ubicada por el diagnóstico inicial) solo cuenta
    // para desbloquear prerrequisitos mientras `attempts === 0`. En cuanto el niño practica esa
    // habilidad al menos una vez (`attempts > 0`), rige únicamente la regla normal (`mastery >= 0.65`)
    // para que un desempeño real bajo no mantenga desbloqueos artificiales.
    return def.prereqs.every(pid => {
      const pst = this.state.skills[pid];
      if (!pst) return false;
      const unlockedByPlacement = Boolean(pst.placed) && (pst.attempts || 0) === 0;
      return (pst.mastery || 0) >= 0.65 || unlockedByPlacement;
    });
  }

  getStatus(skillId) {
    const st = this.getSkillState(skillId);
    if (st.mastery >= 0.85) return 'mastered';
    if (!this.isUnlocked(skillId)) return 'locked';
    if (st.stuckCount >= 2 && st.mastery < 0.65) return 'needs_help';
    if (st.placed && (st.attempts || 0) === 0 && (st.mastery || 0) === 0) return 'placed';
    if (st.attempts > 0 || st.phaseDone.show) return 'in_progress';
    return 'available';
  }

  trackMission(kind, amount = 1) {
    let completed = [];
    if (!Array.isArray(this.state.missions)) this.state.missions = createEndlessMissions(0);
    for (let i = 0; i < this.state.missions.length; i++) {
      const m = this.state.missions[i];
      if (m.kind === kind) {
        m.progress = kind === 'streak' ? Math.max(m.progress, amount) : m.progress + amount;
        if (m.progress >= m.target) {
          this.state.crystals += m.reward;
          this.state.missionsDone = (this.state.missionsDone || 0) + 1;
          completed.push({ ...m });
          // Auto-reemplazar con una nueva misión infinita para que nunca se acaben
          const tpl = pick(MISSION_TEMPLATES);
          const scale = 1 + Math.floor(this.state.missionsDone / 6);
          const tgt = tpl.kind === 'streak' ? Math.min(8, tpl.target + scale - 1) : tpl.target * scale;
          this.state.missions[i] = {
            id: `${tpl.kind}_${Date.now()}_${ri(100, 999)}`,
            kind: tpl.kind,
            label: tpl.label.replace(/\d+/, String(tgt)),
            target: tgt,
            progress: 0,
            reward: tpl.reward + (scale - 1) * 4,
          };
        }
      }
    }
    return completed;
  }

  getHighScore(gameId) {
    return toSafeScore(this.state.highScores?.[gameId]);
  }

  updateHighScore(gameId, score) {
    if (!gameId) return false;
    const safeScore = toSafeScore(score);
    if (!this.state.highScores) this.state.highScores = {};
    const prev = toSafeScore(this.state.highScores[gameId]);
    if (safeScore > prev) {
      this.state.highScores[gameId] = safeScore;
      this.save();
      return true;
    }
    return false;
  }

  markPhaseDone(skillId, phase) {
    const st = this.state.skills[skillId];
    if (!st) return;
    if (!st.phaseDone[phase]) {
      st.phaseDone[phase] = true;
      if (phase === 'show') st.mastery = Math.max(st.mastery, 0.15);
      if (phase === 'guided') st.mastery = Math.max(st.mastery, 0.32);
      if (phase === 'challenge') {
        st.mastery = Math.min(1, +(st.mastery + 0.18).toFixed(3));
        this.state.crystals += 2;
      }
      st.lastPracticed = Date.now();
      this.save();
    }
  }

  // Micro-evaluación + Maestría Infinita ★
  recordAttempt(skillId, { ok, ms = 5000, hints = 0, mode = 'solo', affectsMastery = true, skipLeitnerExpand = false, ignoreSpeed = false } = {}) {
    const st = this.state.skills[skillId];
    const def = SKILL_MAP[skillId];
    if (!st || !def) return { action: 'stay', delta: 0, completedMissions: [], affectsMastery: false };

    const now = Date.now();
    // Cuando ignoreSpeed está activo (ej. primera ronda de Automatizar con papel y lápiz),
    // el tiempo de respuesta (ms) no pesa en dominio, cristales extra ni subida rápida.
    const fast = !ignoreSpeed && ms < 5500 && hints === 0;
    const shouldAffect = affectsMastery !== false && !NON_MASTERY_MODES.has(mode);

    // Modos Arcade / Playground / Jugar / Predecir / Nombrar no alteran dominio ni disparan retrocesos
    if (!shouldAffect) {
      const completedMissions = [];
      if (ok && mode === 'arcade') {
        this.state.crystals += 1;
        this.save();
      }
      return {
        action: 'stay',
        recommendation: null,
        mastery: st.mastery,
        delta: 0,
        fast,
        tierUp: false,
        endlessTier: st.endlessTier,
        completedMissions,
        affectsMastery: false,
      };
    }

    const prevMastery = st.mastery;
    let tierUp = false;

    st.attempts += 1;
    this.state.totalSolved += 1;
    st.lastPracticed = now;

    let delta = 0;
    const completedMissions = [];
    if (ok) {
      st.correct += 1;
      st.streak += 1;
      this.state.totalCorrect += 1;
      this.state.currentStreak += 1;
      this.state.bestStreak = Math.max(this.state.bestStreak, this.state.currentStreak);
      this.state.crystals += fast ? 2 : 1;
      delta = hints > 0 ? 0.08 : (fast ? 0.22 : 0.15);
      st.mastery = Math.min(1, +(st.mastery + delta).toFixed(3));
      if (st.streak >= 2) st.stuckCount = Math.max(0, st.stuckCount - 1);

      // Maestría infinita ★: si ya estaba al 100% y acierta 3 seguidas en este nivel, sube de estrella ★
      if (st.mastery >= 1 && st.streak > 0 && st.streak % 3 === 0) {
        st.endlessTier = (st.endlessTier || 0) + 1;
        this.state.crystals += 4;
        tierUp = true;
      }

      completedMissions.push(...this.trackMission('solve', 1));
      completedMissions.push(...this.trackMission('streak', this.state.currentStreak));
      if (mode === 'minigame') completedMissions.push(...this.trackMission('minigame', 1));
      if (mode === 'flashcard') completedMissions.push(...this.trackMission('flashcard', 1));
      if (mode === 'world_3d') completedMissions.push(...this.trackMission('world_3d', 1));
    } else {
      st.streak = 0;
      this.state.currentStreak = 0;
      st.stuckCount += 1;
      delta = -0.1;
      st.mastery = Math.max(0, +(st.mastery + delta).toFixed(3));
    }

    st.recent.push({ ok, ms, hints, ts: now });
    if (st.recent.length > 5) st.recent.shift();

    this.state.history.unshift({ ts: now, skillId, ok, ms, hints, mode });
    if (this.state.history.length > 50) this.state.history.pop();

    // Micro-evaluación sobre los últimos 3 ejercicios
    let action = 'stay';
    let recommendation = null;
    const last3 = st.recent.slice(-3);
    const missesIn3 = last3.filter(r => !r.ok).length;
    const fastWinsIn3 = !ignoreSpeed && last3.length === 3 && last3.every(r => r.ok && r.ms < 6000 && r.hints === 0);

    if (!ok && (missesIn3 >= 2 || (st.recent.length >= 2 && !st.recent[st.recent.length - 2].ok))) {
      const weakPrereq = (def.prereqs || [])
        .map(id => ({ id, m: this.state.skills[id]?.mastery || 0 }))
        .sort((x, y) => x.m - y.m)[0];
      if (weakPrereq) {
        action = 'step_back';
        recommendation = weakPrereq.id;
      } else {
        action = 'review_show';
        recommendation = skillId;
      }
    } else if (ok && (st.mastery >= 0.85 || fastWinsIn3)) {
      if (fastWinsIn3 && st.mastery < 0.85) {
        st.mastery = Math.min(1, +(st.mastery + 0.15).toFixed(3));
      }
      if (st.mastery >= 0.85 && prevMastery < 0.85) {
        this.state.crystals += 5;
        if (!skipLeitnerExpand) this.expandLeitnerForSkill(skillId);
      }
      const next = this.selectNextSkill(skillId);
      action = 'level_up';
      recommendation = next?.id || skillId;
    }

    this.save();
    return { action, recommendation, mastery: st.mastery, delta, fast, tierUp, endlessTier: st.endlessTier, completedMissions, affectsMastery: true };
  }

  // Genera dinámicamente nuevas tarjetas Leitner conforme el alumno domina habilidades (mazo inacabable)
  expandLeitnerForSkill(skillId) {
    const def = SKILL_MAP[skillId];
    if (!def) return;
    const st = this.getSkillState(skillId);
    const existingCount = this.state.leitner.filter(c => c.skillId === skillId).length;
    if (existingCount >= 8) return;
    for (let i = 0; i < 3; i++) {
      const p = def.makeProblem(st.endlessTier || 0);
      if (typeof p.answer === 'number' && p.text.length <= 22) {
        const id = `dyn_${skillId}_${Date.now()}_${i}`;
        if (!this.state.leitner.some(c => c.q === p.text)) {
          this.state.leitner.push({ id, skillId, q: p.text, a: p.answer, box: 1, nextDue: 0, seen: 0, ok: 0 });
        }
      }
    }
  }

  selectNextSkill(excludeId = null) {
    const unlocked = SKILLS.filter(s => this.isUnlocked(s.id) && s.id !== excludeId);
    const struggling = unlocked.find(s => this.getStatus(s.id) === 'needs_help');
    if (struggling) return struggling;

    const inProg = unlocked
      .filter(s => {
        const m = this.state.skills[s.id].mastery;
        return m > 0 && m < 0.85;
      })
      .sort((a, b) => this.state.skills[a.id].mastery - this.state.skills[b.id].mastery);
    if (inProg.length) return inProg[0];

    const avail = unlocked.find(s => {
      const st = this.state.skills[s.id];
      return st.mastery < 0.85 && !(st.placed && (st.attempts || 0) === 0);
    }) || unlocked.find(s => this.state.skills[s.id].mastery < 0.85);
    if (avail) return avail;

    // Si ya dominó todas las 30 habilidades: rotación infinita por Maestría ★ más baja y más antigua
    const oldest = SKILLS.slice().sort((a, b) =>
      (this.state.skills[a.id].endlessTier || 0) - (this.state.skills[b.id].endlessTier || 0) ||
      (this.state.skills[a.id].lastPracticed || 0) - (this.state.skills[b.id].lastPracticed || 0)
    )[0];
    return oldest || SKILLS[0];
  }

  generateProblem(skillId) {
    const def = SKILL_MAP[skillId] || this.selectNextSkill();
    const st = this.state.skills[def.id];
    const tier = st.endlessTier || 0;
    let prob = def.makeProblem(tier);
    for (let i = 0; i < 6; i++) {
      if (prob.text !== st.lastPrompt) break;
      prob = def.makeProblem(tier);
    }
    st.lastPrompt = prob.text;
    prob.endlessTier = tier;
    return prob;
  }

  // ===== SISTEMA DE CAJAS DE LEITNER =====
  getNextFlashcard(filterSkillId = null) {
    const now = Date.now();
    let pool = this.state.leitner;
    if (filterSkillId) {
      const filtered = pool.filter(c => c.skillId === filterSkillId);
      if (filtered.length >= 3) pool = filtered;
    }
    const due = pool.filter(c => (c.nextDue || 0) <= now).sort((a, b) => a.box - b.box || a.nextDue - b.nextDue);
    if (due.length) return due[ri(0, Math.min(2, due.length - 1))];
    const sorted = pool.slice().sort((a, b) => a.box - b.box || a.nextDue - b.nextDue);
    return sorted[ri(0, Math.min(3, sorted.length - 1))];
  }

  reviewFlashcard(cardId, ok, ms = 3000, opts = {}) {
    const card = this.state.leitner.find(c => c.id === cardId);
    if (!card) return null;
    const affectsMastery = opts.affectsMastery !== false;
    const ignoreSpeed = Boolean(opts.ignoreSpeed);
    const prevBox = card.box;

    if (!affectsMastery) {
      const evalRes = this.recordAttempt(card.skillId, { ok, ms, hints: 0, mode: 'arcade', affectsMastery: false, ignoreSpeed });
      return { card, prevBox, newBox: card.box, completedMissions: evalRes.completedMissions, affectsMastery: false };
    }

    card.seen = (card.seen || 0) + 1;
    if (ok) {
      card.ok = (card.ok || 0) + 1;
      card.box = Math.min(5, card.box + 1);
    } else {
      card.box = 1;
    }
    card.nextDue = Date.now() + LEITNER_INTERVALS_MS[card.box - 1];
    const evalRes = this.recordAttempt(card.skillId, { ok, ms, hints: 0, mode: 'flashcard', affectsMastery: true, ignoreSpeed });
    this.save();
    return {
      card,
      prevBox,
      newBox: card.box,
      completedMissions: evalRes.completedMissions,
      affectsMastery: true,
      ignoreSpeed,
      evalRes,
    };
  }

  getLeitnerSummary() {
    const boxes = [0, 0, 0, 0, 0];
    for (const c of this.state.leitner) {
      boxes[Math.max(0, Math.min(4, (c.box || 1) - 1))] += 1;
    }
    return boxes;
  }

  recordSessionClose({ durationSec, solved, correct, skills }) {
    this.state.totalSeconds += Math.max(0, Math.round(durationSec));
    this.state.sessions.unshift({
      ts: Date.now(),
      durationSec: Math.round(durationSec),
      solved,
      correct,
      skills: Array.from(new Set(skills)),
    });
    if (this.state.sessions.length > 20) this.state.sessions.pop();
    this.save();
  }

  getParentReport() {
    const mastered = [], inProgress = [], needsHelp = [], locked = [];
    let totalStars = 0;

    for (const s of SKILLS) {
      const st = this.getSkillState(s.id);
      const status = this.getStatus(s.id);
      totalStars += st.endlessTier || 0;
      const entry = {
        ...s, ...st, status,
        accuracy: st.attempts ? Math.round((st.correct / st.attempts) * 100) : null,
      };
      if (status === 'mastered') mastered.push(entry);
      else if (status === 'needs_help') needsHelp.push(entry);
      else if (status === 'locked') locked.push(entry);
      else inProgress.push(entry);
    }

    const branchStats = BRANCHES.map(b => {
      const nodes = SKILLS.filter(s => s.branch === b.id);
      const avg = nodes.reduce((acc, n) => acc + (this.state.skills[n.id]?.mastery || 0), 0) / nodes.length;
      const done = nodes.filter(n => (this.state.skills[n.id]?.mastery || 0) >= 0.85).length;
      return { ...b, avgMastery: Math.round(avg * 100), done, total: nodes.length };
    });

    const overallMastery = Math.round(
      (SKILLS.reduce((acc, s) => acc + (this.state.skills[s.id]?.mastery || 0), 0) / SKILLS.length) * 100
    );
    const accuracy = this.state.totalSolved
      ? Math.round((this.state.totalCorrect / this.state.totalSolved) * 100)
      : 0;

    return {
      overallMastery,
      accuracy,
      totalSolved: this.state.totalSolved,
      totalMinutes: Math.max(0, Math.round(this.state.totalSeconds / 60)),
      bestStreak: this.state.bestStreak,
      crystals: this.state.crystals,
      totalStars,
      missionsDone: this.state.missionsDone || 0,
      mastered,
      inProgress,
      needsHelp,
      locked,
      branchStats,
      leitnerBoxes: this.getLeitnerSummary(),
      recentHistory: this.state.history.slice(0, 12),
      sessions: this.state.sessions.slice(0, 6),
    };
  }
}

export const engine = new AdaptiveEngine();
