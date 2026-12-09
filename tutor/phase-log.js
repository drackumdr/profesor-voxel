// Registro discreto y 100% local de fases pedagógicas (nunca envía datos fuera del dispositivo)
// Registra por fase: duración, fallos, pistas pedidas, saltos y si abandonó antes de completar.

import { getSelectedVoiceInfo } from './feedback.js';

export const PHASE_LOG_KEY = 'mathcraft_phase_log_v1';
export const PHASE_LOG_META_KEY = 'mathcraft_phase_log_meta_v1';
export const MAX_PHASE_LOG_ENTRIES = 200;

function safeNow() {
  return Date.now();
}

export class PhaseLogger {
  constructor(storage = null, opts = {}) {
    this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.now = typeof opts.now === 'function' ? opts.now : safeNow;
    this.silentConsole = Boolean(opts.silentConsole);
    this.getVoiceInfo = typeof opts.getVoiceInfo === 'function' ? opts.getVoiceInfo : getSelectedVoiceInfo;
    this.entries = this._load();
    this.meta = this._loadMeta();
    this._active = null;
  }

  _loadMeta() {
    if (!this.storage) return { lastSessionClosedByTimer: false };
    try {
      const raw = this.storage.getItem(PHASE_LOG_META_KEY);
      if (!raw) return { lastSessionClosedByTimer: false };
      const parsed = JSON.parse(raw);
      return {
        lastSessionClosedByTimer: Boolean(parsed?.lastSessionClosedByTimer),
      };
    } catch (_) {
      return { lastSessionClosedByTimer: false };
    }
  }

  _saveMeta() {
    if (!this.storage) return;
    try {
      this.storage.setItem(PHASE_LOG_META_KEY, JSON.stringify(this.meta));
    } catch (_) {}
  }

  recordSessionEnd({ byTimer = false } = {}) {
    this.meta = {
      ...this.meta,
      lastSessionClosedByTimer: Boolean(byTimer),
    };
    this._saveMeta();
  }

  _load() {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(PHASE_LOG_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  _save() {
    if (!this.storage) return;
    try {
      this.storage.setItem(PHASE_LOG_KEY, JSON.stringify(this.entries));
    } catch (_) {}
  }

  startPhase(skillId, phase) {
    // Si había una fase abierta sin cerrar, se marca como abandonada antes de abrir la siguiente
    if (this._active) {
      this.endPhase({ abandoned: true });
    }
    const ts = this.now();
    this._active = {
      id: `${skillId}_${phase}_${ts}_${Math.floor(Math.random() * 1000)}`,
      skillId: String(skillId || 'unknown'),
      phase: String(phase || 'unknown'),
      startedAt: ts,
      endedAt: null,
      durationMs: 0,
      fails: 0,
      hints: 0,
      skipped: false,
      abandoned: false,
      closedByTimer: false,
      completed: false,
    };
    return this._active;
  }

  getActive() {
    return this._active ? { ...this._active } : null;
  }

  recordFail(count = 1) {
    if (!this._active) return;
    this._active.fails += Math.max(0, Math.floor(Number(count) || 0));
  }

  recordHint(count = 1) {
    if (!this._active) return;
    this._active.hints += Math.max(0, Math.floor(Number(count) || 0));
  }

  // Saltar Jugar o Predecir se registra como salto, NUNCA como fallo
  markSkipped() {
    if (!this._active) return null;
    return this.endPhase({ skipped: true, completed: false, abandoned: false });
  }

  markCompleted() {
    if (!this._active) return null;
    return this.endPhase({ completed: true, skipped: false, abandoned: false });
  }

  markAbandoned() {
    if (!this._active) return null;
    return this.endPhase({ abandoned: true, completed: false, closedByTimer: false });
  }

  // Cierre disparado por el temporizador de sesión corta: se distingue de un abandono real
  markClosedByTimer() {
    if (!this._active) return null;
    this.recordSessionEnd({ byTimer: true });
    return this.endPhase({ abandoned: false, completed: false, skipped: false, closedByTimer: true });
  }

  endPhase({ completed = false, skipped = false, abandoned = false, closedByTimer = false } = {}) {
    if (!this._active) return null;
    const endedAt = this.now();
    const entry = {
      ...this._active,
      endedAt,
      durationMs: Math.max(0, endedAt - this._active.startedAt),
      completed: Boolean(completed),
      skipped: Boolean(skipped),
      abandoned: Boolean(abandoned),
      closedByTimer: Boolean(closedByTimer),
    };
    this._active = null;

    this.entries.unshift(entry);
    if (this.entries.length > MAX_PHASE_LOG_ENTRIES) {
      this.entries.length = MAX_PHASE_LOG_ENTRIES;
    }
    this._save();

    if (!this.silentConsole && typeof console !== 'undefined' && typeof console.debug === 'function') {
      console.debug('[MathCraft PhaseLog]', entry);
    }
    return entry;
  }

  getEntries() {
    return this.entries.map(e => ({ ...e }));
  }

  clear() {
    this._active = null;
    this.entries = [];
    this.meta = { lastSessionClosedByTimer: false };
    if (this.storage) {
      try {
        this.storage.removeItem(PHASE_LOG_KEY);
        this.storage.removeItem(PHASE_LOG_META_KEY);
      } catch (_) {}
    }
  }

  getSummary() {
    const byPhase = {};
    for (const e of this.entries) {
      const key = `${e.skillId}:${e.phase}`;
      if (!byPhase[key]) {
        byPhase[key] = {
          skillId: e.skillId,
          phase: e.phase,
          visits: 0,
          completed: 0,
          skipped: 0,
          abandoned: 0,
          closedByTimer: 0,
          fails: 0,
          hints: 0,
          totalDurationMs: 0,
          avgDurationSec: 0,
        };
      }
      const b = byPhase[key];
      b.visits += 1;
      if (e.completed) b.completed += 1;
      if (e.skipped) b.skipped += 1;
      if (e.abandoned) b.abandoned += 1;
      if (e.closedByTimer) b.closedByTimer += 1;
      b.fails += e.fails || 0;
      b.hints += e.hints || 0;
      b.totalDurationMs += e.durationMs || 0;
      b.avgDurationSec = +(b.totalDurationMs / b.visits / 1000).toFixed(1);
    }

    const voiceInfo = typeof this.getVoiceInfo === 'function' ? this.getVoiceInfo() : null;
    const voice = {
      name: voiceInfo?.name || null,
      lang: voiceInfo?.lang || null,
    };

    return {
      generatedAt: new Date(this.now()).toISOString(),
      localOnly: true,
      voice,
      sessionClosedByTimer: Boolean(this.meta?.lastSessionClosedByTimer),
      totalEntries: this.entries.length,
      byPhase: Object.values(byPhase),
      entries: this.entries.map(e => ({
        skillId: e.skillId,
        phase: e.phase,
        durationSec: +((e.durationMs || 0) / 1000).toFixed(1),
        fails: e.fails || 0,
        hints: e.hints || 0,
        skipped: Boolean(e.skipped),
        abandoned: Boolean(e.abandoned),
        closedByTimer: Boolean(e.closedByTimer),
        completed: Boolean(e.completed),
        startedAt: new Date(e.startedAt).toISOString(),
      })),
    };
  }

  formatExportText() {
    const summary = this.getSummary();
    const voiceLabel = summary.voice?.name
      ? `${summary.voice.name} (${summary.voice.lang || 'sin idioma'})`
      : 'No detectada (respaldo es-MX)';
    const lines = [
      '=== MathCraft — Registro local de fases ===',
      `Generado: ${summary.generatedAt}`,
      `Voz seleccionada: ${voiceLabel}`,
      `Sesión cerrada por temporizador: ${summary.sessionClosedByTimer ? 'Sí' : 'No'}`,
      `Total de registros: ${summary.totalEntries}`,
      '',
    ];
    if (summary.byPhase.length === 0) {
      lines.push('Sin registros todavía.');
    } else {
      lines.push('Resumen por fase:');
      for (const p of summary.byPhase) {
        lines.push(
          `- ${p.skillId} / ${p.phase}: visitas=${p.visits}, completadas=${p.completed}, saltos=${p.skipped}, abandonos=${p.abandoned}, cierreTimer=${p.closedByTimer}, fallos=${p.fails}, pistas=${p.hints}, prom=${p.avgDurationSec}s`
        );
      }
    }
    lines.push('', 'JSON:', JSON.stringify(summary, null, 2));
    return lines.join('\n');
  }
}

export const phaseLog = new PhaseLogger();
