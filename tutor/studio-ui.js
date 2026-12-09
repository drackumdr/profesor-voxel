// Academia Adaptativa MathCraft — Studio UI (4 Modos: Lecciones, Flashcards, Playground, Arcade + Compuerta de Padres y Puente 3D)

import { SKILLS, SKILL_MAP, BRANCHES, BRANCH_MAP, getSkillById } from './skills.js';
import { engine } from './engine.js';
import { mountLearningCycle } from './cycle.js';
import { mountMinigame, MINIGAME_META, ARCADE_META } from './minigames.js';
import { mountPlayground } from './playground.js';
import { mountParentGate } from './parent-gate.js';
import { mountDiagnostic, shouldLaunchDiagnosticOnStart } from './diagnostic.js';
import { phaseLog } from './phase-log.js';
import { evaluateSessionTimer } from './session-timer.js';
import { pickPhrase, getProfesorFriendlyGreeting } from './phrases.js';
import { worldQuiz } from './world-quiz.js';
import {
  renderTutorAvatar,
  stopSpeech,
  sfxLevelUp,
  sfxStep,
  speakText,
  VOICE_RATES,
  configureSpeech,
  getSelectedVoiceInfo,
} from './feedback.js';

const STATUS_LABEL = {
  mastered: 'Dominada',
  needs_help: 'Necesita apoyo',
  in_progress: 'En progreso',
  placed: 'Ubicada',
  available: 'Disponible',
  locked: 'Bloqueada',
};

export const MAIN_MODES = [
  { id: 'lessons',    icon: '📚', label: 'Lecciones',  speech: 'Lecciones' },
  { id: 'flashcards', icon: '⚡', label: 'Flashcards', speech: 'Flashcards' },
  { id: 'playground', icon: '🧩', label: 'Playground', speech: 'Playground' },
  { id: 'arcade',     icon: '🎮', label: 'Arcade',     speech: 'Arcade' },
];

function normalizeTab(tab) {
  if (!tab || tab === 'map') return 'lessons';
  // TODO [HITO-ETAPA-6]: revisar si algún llamador externo sigue pasando 'minigames'
  if (tab === 'minigames') return 'arcade';
  return tab;
}

class TutorStudio {
  constructor() {
    this.root = null;
    this.isOpen = false;
    this.tab = 'lessons';
    this.activeSkillId = engine.selectNextSkill().id;
    this.activeMinigameId = 'place_value';
    this.activeArcadeId = 'race';
    this.activePlaygroundTable = 'place_value';
    this.parentGateUnlocked = false;
    this.cleanupChild = null;
    this.onCloseCallback = null;
    this.confirmReset = false;
    this.confirmClearLog = false;
    this.copyLogFeedback = '';

    this.sessionStartTs = null;
    this.sessionSolved = 0;
    this.sessionCorrect = 0;
    this.sessionSkills = [];
    this.sessionGoalPending = false;
    this.sessionTimerId = null;
  }

  applyAccessibilityPrefs() {
    configureSpeech({
      rate: engine.state.voiceRate,
      readChoices: engine.state.readChoices,
    });
    const legible = Boolean(engine.state.dyslexiaFont);
    if (this.root) this.root.classList.toggle('mt-legible-font', legible);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('mt-legible-font', legible);
    }
  }

  ensureMounted() {
    if (this.root) return;
    const el = document.createElement('div');
    el.id = 'mtStudio';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Academia Adaptativa MathCraft');
    document.body.appendChild(el);
    this.root = el;
    this.applyAccessibilityPrefs();
  }

  open(initialTab = 'lessons', opts = {}) {
    this.ensureMounted();
    this.isOpen = true;
    this.onCloseCallback = opts.onClose || null;
    if (opts.skillId && SKILL_MAP[opts.skillId]) this.activeSkillId = opts.skillId;
    else this.activeSkillId = engine.selectNextSkill().id;
    const requestedTab = normalizeTab(initialTab);
    this.tab = (requestedTab === 'lessons' && !opts.skipDiagnostic && shouldLaunchDiagnosticOnStart(engine))
      ? 'diagnostic'
      : requestedTab;
    this.confirmReset = false;

    if (!this.sessionStartTs) {
      this.sessionStartTs = Date.now();
      this.sessionSolved = 0;
      this.sessionCorrect = 0;
      this.sessionSkills = [];
      this.sessionGoalPending = false;
    }
    this.startTimerLoop();
    this.root.classList.add('open');
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.clearChild();
    stopSpeech();
    if (this.sessionTimerId) { clearInterval(this.sessionTimerId); this.sessionTimerId = null; }
    this.isOpen = false;
    this.parentGateUnlocked = false;
    this.root?.classList.remove('open');
    const cb = this.onCloseCallback;
    this.onCloseCallback = null;
    if (cb) cb();
  }

  clearChild() {
    if (this.cleanupChild) { this.cleanupChild(); this.cleanupChild = null; }
  }

  startTimerLoop() {
    if (this.sessionTimerId) clearInterval(this.sessionTimerId);
    this.sessionTimerId = setInterval(() => {
      if (!this.isOpen || !this.sessionStartTs) return;
      const elapsedSec = Math.floor((Date.now() - this.sessionStartTs) / 1000);
      const targetSec = (engine.state.sessionMinutes || 5) * 60;
      const state = evaluateSessionTimer({
        tab: this.tab,
        elapsedSec,
        targetSec,
        sessionSolved: this.sessionSolved,
        hasActivePhase: Boolean(phaseLog.getActive()),
      });
      if (!state.clockText) return;

      const timerEl = this.root?.querySelector('#mtSessionClock');
      if (timerEl) {
        timerEl.textContent = state.clockText;
        timerEl.style.color = state.deferUntilRoundEnd ? '#facc15' : '';
      }

      if (state.deferUntilRoundEnd) {
        this.sessionGoalPending = true;
        const endBtn = this.root?.querySelector('#mtEndSession');
        if (endBtn) endBtn.classList.add('on');
        return;
      }

      if (state.shouldCloseNow) {
        this.finishSession({ byTimer: true });
      }
    }, 1000);
  }

  onSessionTick({ ok, skillId }) {
    this.sessionSolved += 1;
    if (ok) this.sessionCorrect += 1;
    if (skillId) this.sessionSkills.push(skillId);
    const statEl = this.root?.querySelector('#mtSubStats');
    if (statEl) {
      const report = engine.getParentReport();
      statEl.textContent = `Dominio ${report.overallMastery}% · ★${report.totalStars} · ${engine.state.crystals} cristales · Hoy ${this.sessionSolved}`;
    }
  }

  finishSession({ byTimer = false } = {}) {
    this.sessionGoalPending = false;
    if (byTimer && phaseLog.getActive()) {
      phaseLog.markClosedByTimer();
    } else {
      phaseLog.recordSessionEnd({ byTimer: Boolean(byTimer) });
    }
    const dur = this.sessionStartTs ? Math.max(10, Math.round((Date.now() - this.sessionStartTs) / 1000)) : 60;
    engine.recordSessionClose({
      durationSec: dur,
      solved: this.sessionSolved,
      correct: this.sessionCorrect,
      skills: this.sessionSkills,
    });
    sfxLevelUp();
    speakText(pickPhrase('sessionClose'), engine.state.voiceEnabled);
    this.tab = 'session_done';
    this.render();
  }

  setTab(tab, extra = {}) {
    this.clearChild();
    stopSpeech();
    if (extra.skillId) this.activeSkillId = extra.skillId;
    if (extra.gameId) {
      this.activeMinigameId = extra.gameId;
      if (ARCADE_META.some(g => g.id === extra.gameId)) this.activeArcadeId = extra.gameId;
    }
    if (extra.tableId) this.activePlaygroundTable = extra.tableId;
    this.tab = normalizeTab(tab);
    this.confirmReset = false;
    this.confirmClearLog = false;
    this.copyLogFeedback = '';
    this.render();
  }

  render() {
    if (!this.root) return;
    this.clearChild();
    const report = engine.getParentReport();
    const elapsedSec = this.sessionStartTs ? Math.floor((Date.now() - this.sessionStartTs) / 1000) : 0;
    const targetSec = (engine.state.sessionMinutes || 5) * 60;
    const rem = Math.max(0, targetSec - elapsedSec);
    const timerSnap = evaluateSessionTimer({
      tab: this.tab,
      elapsedSec,
      targetSec,
      sessionSolved: this.sessionSolved,
      hasActivePhase: Boolean(phaseLog.getActive()),
    });
    const clockTxt = this.sessionGoalPending
      ? 'Meta alcanzada · termina esta ronda'
      : (timerSnap.clockText || (rem > 0 ? `Sesión ${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}` : 'Meta de sesión alcanzada'));
    const isLessonsGroup = this.tab === 'lessons' || this.tab === 'practice' || this.tab === 'lesson_challenge';
    const isPlayground = this.tab === 'playground';
    const isArcade = this.tab === 'arcade';

    let subbarMetaHtml = '';
    if (isPlayground) {
      subbarMetaHtml = `<span>🌿 Exploración libre · Sin reloj ni puntos</span>`;
    } else if (isArcade) {
      subbarMetaHtml = `<span>🎮 Arcade · Récords locales sin afectar tu dominio</span>`;
    } else if (this.tab === 'parents') {
      subbarMetaHtml = `<span>${this.parentGateUnlocked ? '🔓 Zona de Padres activa' : '🔒 Zona protegida para adultos'}</span>`;
    } else {
      subbarMetaHtml = `
        <span id="mtSubStats" class="mt-tabular">Dominio ${report.overallMastery}% · ★${report.totalStars} · ${engine.state.crystals} cristales · Hoy ${this.sessionSolved}</span>
        <span aria-hidden="true">·</span>
        <span id="mtSessionClock" class="mt-tabular" ${this.sessionGoalPending ? 'style="color:#facc15"' : ''}>${clockTxt}</span>
      `;
    }

    this.root.innerHTML = `
      <header class="mt-topbar">
        <div class="mt-brand">Academia MathCraft</div>
        <nav class="mt-nav mt-mode-nav" aria-label="Modos principales">
          ${MAIN_MODES.map(m => {
            const active = m.id === 'lessons' ? isLessonsGroup : this.tab === m.id;
            return `
              <button type="button" class="mt-mode-btn ${active ? 'active' : ''}" data-tab="${m.id}" data-speech="${m.speech}">
                <span class="mt-mode-icon" aria-hidden="true">${m.icon}</span>
                <span class="mt-mode-lbl">${m.label}</span>
              </button>
            `;
          }).join('')}
        </nav>
        <div class="mt-top-actions">
          <button type="button" class="mt-parent-btn ${this.tab === 'parents' ? 'active' : ''}" id="mtOpenParents" aria-label="Panel de Padres">
            ${this.parentGateUnlocked ? '🔓 Padres' : '🔒 Padres'}
          </button>
          <button type="button" class="mt-top-cta" id="mtCloseStudio">Volver al 3D</button>
        </div>
      </header>

      <div class="mt-subbar ${isPlayground ? 'mt-subbar-calm' : ''}">
        <div class="mt-subbar-meta">
          ${subbarMetaHtml}
        </div>
        <div class="mt-subbar-actions">
          <button type="button" class="mt-inline-toggle ${engine.state.voiceEnabled ? 'on' : ''}" id="mtToggleVoice" aria-label="Activar o desactivar voz">
            ${engine.state.voiceEnabled ? '🔊 Voz: ON' : '🔇 Voz: OFF'}
          </button>
          <button type="button" class="mt-inline-toggle" id="mtCycleRate" title="Cambiar velocidad de la voz" aria-label="Velocidad de voz">
            ${engine.state.voiceRate === 0.8 ? '🐢 0.8×' : engine.state.voiceRate === 1.15 ? '⚡ 1.15×' : '🗣️ 1.0×'}
          </button>
          ${!isPlayground && !isArcade && this.tab !== 'parents' && (this.sessionSolved > 0 || this.sessionGoalPending) && this.tab !== 'session_done'
            ? `<button type="button" class="mt-inline-toggle ${this.sessionGoalPending ? 'on' : ''}" id="mtEndSession">Cerrar sesión</button>`
            : ''}
        </div>
      </div>

      <main class="mt-body">
        <div class="mt-container" id="mtBodyInner"></div>
      </main>
    `;
    this.applyAccessibilityPrefs();

    this.root.querySelector('#mtCloseStudio')?.addEventListener('click', () => this.close());
    this.root.querySelector('#mtOpenParents')?.addEventListener('click', () => {
      sfxStep();
      this.setTab('parents');
    });
    this.root.querySelectorAll('.mt-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sfxStep();
        const nextTab = btn.dataset.tab;
        const speech = btn.dataset.speech || btn.textContent.trim();
        this.setTab(nextTab);
        speakText(speech, engine.state.voiceEnabled);
      });
    });
    this.root.querySelector('#mtToggleVoice')?.addEventListener('click', () => {
      engine.state.voiceEnabled = !engine.state.voiceEnabled;
      if (!engine.state.voiceEnabled) stopSpeech();
      engine.save();
      this.render();
    });
    this.root.querySelector('#mtCycleRate')?.addEventListener('click', () => {
      const idx = VOICE_RATES.indexOf(engine.state.voiceRate);
      const nextRate = VOICE_RATES[(idx + 1) % VOICE_RATES.length];
      engine.setVoiceRate(nextRate);
      this.applyAccessibilityPrefs();
      sfxStep();
      this.render();
      speakText(`Velocidad ${nextRate === 0.8 ? 'lenta' : nextRate === 1.15 ? 'rápida' : 'normal'}.`, engine.state.voiceEnabled);
    });
    this.root.querySelector('#mtEndSession')?.addEventListener('click', () => this.finishSession());

    const body = this.root.querySelector('#mtBodyInner');
    if (this.tab === 'diagnostic') this.renderDiagnostic(body);
    else if (this.tab === 'lessons') this.renderMap(body);
    else if (this.tab === 'practice') this.renderPractice(body);
    else if (this.tab === 'lesson_challenge') this.renderLessonChallenge(body);
    else if (this.tab === 'flashcards') this.renderFlashcards(body);
    else if (this.tab === 'playground') this.renderPlayground(body);
    else if (this.tab === 'arcade') this.renderArcade(body);
    else if (this.tab === 'parents') this.renderParents(body);
    else if (this.tab === 'session_done') this.renderSessionDone(body);
  }

  renderDiagnostic(container) {
    this.cleanupChild = mountDiagnostic(container, {
      onFinish: ({ skillId, goPractice } = {}) => {
        if (goPractice && skillId) this.setTab('practice', { skillId });
        else this.setTab('lessons', { skillId });
      },
      onSkip: () => this.setTab('lessons'),
    });
  }

  renderMap(container) {
    const recommended = engine.selectNextSkill();
    const recState = engine.getSkillState(recommended.id);
    const report = engine.getParentReport();
    const missions = engine.state.missions || [];

    const colW = 158;
    const rowH = 116;
    const padX = 12;
    const padY = 48;
    const posOf = (sk) => ({ x: padX + sk.col * colW, y: padY + sk.row * rowH });

    const lines = [];
    for (const sk of SKILLS) {
      const p2 = posOf(sk);
      for (const pid of sk.prereqs || []) {
        const pre = SKILL_MAP[pid];
        if (!pre) continue;
        const p1 = posOf(pre);
        const x1 = p1.x + 73, y1 = p1.y + 40;
        const x2 = p2.x + 73, y2 = p2.y + 40;
        const preMastered = (engine.state.skills[pid]?.mastery || 0) >= 0.65;
        lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${preMastered ? '#38bdf8' : '#26344d'}" stroke-width="${preMastered ? '2.4' : '1.5'}" stroke-dasharray="${preMastered ? '' : '5 4'}" />`);
      }
    }

    const nodesHtml = SKILLS.map(sk => {
      const st = engine.getSkillState(sk.id);
      const status = engine.getStatus(sk.id);
      const pct = Math.round(st.mastery * 100);
      const star = st.endlessTier ? ` ★${st.endlessTier}` : '';
      const br = BRANCH_MAP[sk.branch];
      const pos = posOf(sk);
      const isRec = sk.id === recommended.id;
      return `
        <button type="button" class="mt-node ${status} ${isRec ? 'recommended' : ''}" data-skill="${sk.id}" style="left:${pos.x}px;top:${pos.y}px">
          <div class="mt-node-top">
            <span>${STATUS_LABEL[status]}</span>
            <span class="mt-tabular">${pct}%${star}</span>
          </div>
          <div class="mt-node-title">${sk.title}</div>
          <div class="mt-muted" style="font-size:11px">${sk.short}</div>
          <div class="mt-node-bar"><span style="width:${pct}%;background:${br.color}"></span></div>
        </button>
      `;
    }).join('');

    container.innerHTML = `
      <section class="mt-map-hero">
        <div class="mt-map-hero-left">
          ${renderTutorAvatar('animado', 66)}
          <div>
            <h2>Siguiente paso: ${recommended.title}</h2>
            <p>${BRANCH_MAP[recommended.branch].name} · Dominio ${Math.round(recState.mastery * 100)}%${recState.endlessTier ? ` · Maestría ★${recState.endlessTier}` : ''} · Enseña antes de preguntar y escala sin límite</p>
          </div>
        </div>
        <div class="mt-map-hero-cta">
          <button type="button" class="mt-btn-pri" id="mtStartRec">Practicar ahora</button>
          <button type="button" class="mt-btn-sec" id="mtGoPlayground">🧩 Playground</button>
        </div>
      </section>

      <section class="mt-missions-strip" aria-label="Misiones activas">
        ${missions.map(m => {
          const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
          return `
            <div class="mt-mission-card">
              <div class="mt-mission-top">
                <span>${m.label}</span>
                <strong class="mt-tabular">+${m.reward} 💎</strong>
              </div>
              <div class="mt-muted mt-tabular">${m.progress} / ${m.target}</div>
              <div class="mt-medal-bar"><span style="width:${pct}%;background:#facc15"></span></div>
            </div>
          `;
        }).join('')}
      </section>

      <div class="mt-map-wrap">
        <div class="mt-map-canvas tall">
          <div class="mt-branch-headers">
            ${BRANCHES.map(b => `<div class="mt-bhead" style="color:${b.color}">${b.name}</div>`).join('')}
          </div>
          <svg class="mt-map-svg" viewBox="0 0 960 645" preserveAspectRatio="none">${lines.join('')}</svg>
          ${nodesHtml}
        </div>
      </div>

      <section class="mt-collection" aria-label="Colección por rama">
        ${report.branchStats.map(b => `
          <div class="mt-medal">
            <div class="mt-medal-head">
              <span style="color:${b.color}">${b.name}</span>
              <span class="mt-tabular">${b.done}/${b.total}</span>
            </div>
            <div class="mt-muted">Dominio promedio ${b.avgMastery}%</div>
            <div class="mt-medal-bar"><span style="width:${b.avgMastery}%;background:${b.color}"></span></div>
          </div>
        `).join('')}
      </section>
    `;

    container.querySelector('#mtStartRec')?.addEventListener('click', () => this.setTab('practice', { skillId: recommended.id }));
    container.querySelector('#mtGoPlayground')?.addEventListener('click', () => {
      sfxStep();
      this.setTab('playground');
      speakText('Playground', engine.state.voiceEnabled);
    });
    container.querySelectorAll('.mt-node').forEach(btn => {
      btn.addEventListener('click', () => { sfxStep(); this.setTab('practice', { skillId: btn.dataset.skill }); });
    });
  }

  renderPractice(container) {
    this.cleanupChild = mountLearningCycle(container, this.activeSkillId, {
      onBack: () => {
        if (this.sessionGoalPending && !phaseLog.getActive()) {
          this.finishSession({ byTimer: true });
        } else {
          this.setTab('lessons');
        }
      },
      onSelectSkill: (nextId) => this.setTab('practice', { skillId: nextId }),
      onLaunchChallenge: (sid) => {
        const sk = getSkillById(sid);
        this.setTab('lesson_challenge', { skillId: sid, gameId: sk.minigame });
      },
      onSessionTick: (ev) => this.onSessionTick(ev),
      onRoundComplete: () => {
        if (this.sessionGoalPending) {
          this.finishSession({ byTimer: true });
          return true;
        }
        return false;
      },
    });
  }

  renderLessonChallenge(container) {
    const sk = getSkillById(this.activeSkillId);
    const gid = this.activeMinigameId || sk.minigame || 'race';
    const meta = MINIGAME_META[gid] || MINIGAME_META.race;
    container.innerHTML = `
      <div class="mt-cycle-head" style="margin-bottom:16px">
        <button type="button" class="mt-btn-sec" id="mtBackMap">← Mapa de Lecciones</button>
        <div class="mt-cycle-title"><strong>Reto: ${sk.title}</strong> · <span class="mt-muted">${meta.title}</span></div>
      </div>
      <div id="mtLessonChalHost"></div>
    `;
    container.querySelector('#mtBackMap')?.addEventListener('click', () => this.setTab('lessons'));
    const host = container.querySelector('#mtLessonChalHost');
    this.cleanupChild = mountMinigame(host, gid, this.activeSkillId, {
      challengeOnly: true,
      leitnerOnly: gid === 'flashcards',
      onTick: (ev) => this.onSessionTick(ev),
      onComplete: () => {
        if (this.sessionGoalPending) this.finishSession({ byTimer: true });
        else this.setTab('lessons');
      },
    });
  }

  renderPlayground(container) {
    this.cleanupChild = mountPlayground(container, {
      initialTable: this.activePlaygroundTable,
      isVoiceEnabled: () => engine.state.voiceEnabled,
      onSelectTable: (tableId) => { this.activePlaygroundTable = tableId; },
    });
  }

  renderArcade(container) {
    container.innerHTML = `
      <section class="mt-arcade-shell" aria-label="Modo Arcade">
        <div class="mt-arcade-picker" role="tablist" aria-label="Juegos Arcade">
          ${ARCADE_META.map(g => {
            const best = engine.getHighScore(g.id);
            const active = this.activeArcadeId === g.id;
            return `
              <button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" class="mt-arcade-card ${active ? 'active' : ''}" data-aid="${g.id}" data-speech="${g.speech}">
                <span class="mt-arcade-icon" aria-hidden="true">${g.icon}</span>
                <span class="mt-arcade-copy">
                  <strong>${g.title}</strong>
                  <small>${g.short}</small>
                  <span class="mt-arcade-best mt-tabular">🏆 Récord ${best}</span>
                </span>
              </button>
            `;
          }).join('')}
        </div>
        <div id="mtArcadeHost"></div>
      </section>
    `;

    container.querySelectorAll('[data-aid]').forEach(btn => {
      btn.addEventListener('click', () => {
        sfxStep();
        this.activeArcadeId = btn.dataset.aid;
        const speech = btn.dataset.speech || btn.textContent.trim();
        this.renderArcade(container);
        speakText(speech, engine.state.voiceEnabled);
      });
    });

    const host = container.querySelector('#mtArcadeHost');
    this.cleanupChild = mountMinigame(host, this.activeArcadeId, this.activeSkillId, {
      endless: true,
      arcadeOnly: true,
      initialBlitz: this.activeArcadeId === 'flashcards',
      onComplete: () => this.setTab('arcade'),
    });
  }

  // TODO [HITO-ETAPA-6]: revisar si algún módulo externo llama renderMinigames() directamente
  renderMinigames(container) {
    this.renderArcade(container);
  }

  renderFlashcards(container) {
    this.cleanupChild = mountMinigame(container, 'flashcards', null, {
      leitnerOnly: true,
      onTick: (ev) => this.onSessionTick(ev),
      onComplete: () => {
        if (this.sessionGoalPending) this.finishSession({ byTimer: true });
        else this.setTab('lessons');
      },
    });
  }

  renderParents(container) {
    if (!this.parentGateUnlocked) {
      this.cleanupChild = mountParentGate(container, {
        onUnlock: () => {
          this.parentGateUnlocked = true;
          this.render();
        },
        onCancel: () => this.setTab('lessons'),
      });
      return;
    }

    const r = engine.getParentReport();
    const voiceInfo = getSelectedVoiceInfo();
    const activeVoiceLabel = voiceInfo.name
      ? `${voiceInfo.name} (${voiceInfo.lang || 'es-MX'})`
      : 'Predeterminada del dispositivo (es-MX)';
    const stuckList = r.needsHelp.length
      ? r.needsHelp
      : r.inProgress.filter(s => s.attempts > 0 && s.mastery < 0.65).slice(0, 4);

    container.innerHTML = `
      <div class="mt-parents-top">
        <div>
          <h2 style="margin:0;font-size:19px">Panel de Padres y Maestros</h2>
          <p class="mt-muted" style="margin:2px 0 0">Reporte real del currículo y configuración protegida.</p>
        </div>
        <button type="button" class="mt-btn-sec" id="mtLockParents">🔒 Bloquear panel</button>
      </div>

      <div class="mt-kpi-grid">
        <div class="mt-kpi-card"><span>Dominio del currículo</span><strong class="mt-tabular">${r.overallMastery}%</strong></div>
        <div class="mt-kpi-card"><span>Precisión global</span><strong class="mt-tabular">${r.accuracy}%</strong></div>
        <div class="mt-kpi-card"><span>Ejercicios · Estrellas</span><strong class="mt-tabular">${r.totalSolved} · ★${r.totalStars}</strong></div>
        <div class="mt-kpi-card"><span>Racha · Misiones</span><strong class="mt-tabular">${r.bestStreak} · ${r.missionsDone}</strong></div>
      </div>

      <div class="mt-report-split">
        <section class="mt-panel">
          <h3>Dónde se atoró / Requiere apoyo</h3>
          ${stuckList.length ? `
            <div class="mt-list">
              ${stuckList.map(s => {
                const preNames = (s.prereqs || []).map(id => getSkillById(id).title).join(', ');
                return `
                  <div class="mt-list-row">
                    <div>
                      <strong>${s.title}</strong>
                      <small>Dominio ${Math.round(s.mastery * 100)}% · ${s.accuracy !== null ? `Precisión ${s.accuracy}%` : 'Iniciada'}${preNames ? ` · Prerrequisito: ${preNames}` : ''}</small>
                    </div>
                    <button type="button" class="mt-btn-sec" data-go-skill="${s.id}">Practicar</button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<p class="mt-muted">Sin bloqueos detectados. Conforme resuelva cuadernos 3D o minijuegos, verás aquí qué prerrequisito conviene reforzar.</p>`}
        </section>

        <section class="mt-panel">
          <h3>Habilidades dominadas (${r.mastered.length}/${SKILLS.length})</h3>
          ${r.mastered.length ? `
            <div class="mt-list">
              ${r.mastered.map(s => `
                <div class="mt-list-row">
                  <div>
                    <strong>${s.title}${s.endlessTier ? ` · ★${s.endlessTier}` : ''}</strong>
                    <small>${BRANCH_MAP[s.branch].name} · ${s.attempts} intentos</small>
                  </div>
                  <span class="mt-status-ok mt-tabular">Dominada ${Math.round(s.mastery * 100)}%</span>
                </div>
              `).join('')}
            </div>
          ` : `<p class="mt-muted">Aún no hay habilidades al 85%+. Cada cuaderno 3D y cada minijuego suma dominio real.</p>`}
        </section>
      </div>

      <div class="mt-report-split">
        <section class="mt-panel">
          <h3>Progreso por rama y Cajas Leitner (${engine.state.leitner.length} tarjetas)</h3>
          <div class="mt-list" style="margin-bottom:16px">
            ${r.branchStats.map(b => `
              <div class="mt-list-row">
                <div style="flex:1">
                  <strong>${b.name}</strong>
                  <div class="mt-medal-bar"><span style="width:${b.avgMastery}%;background:${b.color}"></span></div>
                </div>
                <span class="mt-tabular" style="min-width:44px;text-align:right">${b.avgMastery}%</span>
              </div>
            `).join('')}
          </div>
          <div class="mt-leitner-strip">
            ${r.leitnerBoxes.map((cnt, i) => `
              <div class="mt-lbox"><span>Caja ${i + 1}</span><strong class="mt-tabular">${cnt}</strong></div>
            `).join('')}
          </div>
        </section>

        <section class="mt-panel">
          <h3>Configuración de sesiones y mundo 3D</h3>
          <div class="mt-list">
            <div class="mt-list-row">
              <div><strong>Duración de sesión corta</strong><small>Cierre guiado automático</small></div>
              <div class="mt-action-row">
                ${[5, 8, 10].map(m => `<button type="button" class="mt-inline-toggle ${engine.state.sessionMinutes === m ? 'on' : ''}" data-mins="${m}">${m} min</button>`).join('')}
              </div>
            </div>
            <div class="mt-list-row">
              <div><strong>Tutor visual en Cuadernos 3D</strong><small>Reemplaza operaciones simples por tablero adaptativo y Retos Dorados</small></div>
              <button type="button" class="mt-inline-toggle ${engine.state.adaptiveIn3D ? 'on' : ''}" id="mtPar3D">${engine.state.adaptiveIn3D ? 'Activado' : 'Desactivado'}</button>
            </div>
            <div class="mt-list-row">
              <div><strong>Velocidad de la voz (es-MX)</strong><small>Voz activa: ${activeVoiceLabel}</small></div>
              <div class="mt-action-row">
                ${VOICE_RATES.map(r => `<button type="button" class="mt-inline-toggle ${engine.state.voiceRate === r ? 'on' : ''}" data-vrate="${r}">${r}×</button>`).join('')}
              </div>
            </div>
            <div class="mt-list-row">
              <div><strong>Lectura automática de opciones</strong><small>Lee también los botones de opción en Predecir, Nombrar y Diagnóstico</small></div>
              <button type="button" class="mt-inline-toggle ${engine.state.readChoices ? 'on' : ''}" id="mtParReadChoices">${engine.state.readChoices ? 'Activada' : 'Desactivada'}</button>
            </div>
            <div class="mt-list-row">
              <div><strong>Tipografía extra-legible</strong><small>Letras más abiertas y espaciadas para lectura cómoda</small></div>
              <button type="button" class="mt-inline-toggle ${engine.state.dyslexiaFont ? 'on' : ''}" id="mtParLegible">${engine.state.dyslexiaFont ? 'Activada' : 'Desactivada'}</button>
            </div>
            <div class="mt-list-row">
              <div><strong>Modo del mundo 3D</strong><small>Amigable: sin sustos ni furia al fallar; explica paso a paso y deja reintentar</small></div>
              <button type="button" class="mt-inline-toggle ${engine.isFriendly3D() ? 'on' : ''}" id="mtParFriendly">${engine.isFriendly3D() ? '🌿 Explorador Amigable' : '🏃 Persecución Clásica'}</button>
            </div>
            <div class="mt-list-row">
              <div>
                <strong>Registro de fases (solo local)</strong>
                <small>${phaseLog.getEntries().length} registros en este dispositivo · tiempo, fallos, pistas, saltos y abandonos${this.copyLogFeedback ? ` · <span style="color:#4ade80">${this.copyLogFeedback}</span>` : ''}</small>
              </div>
              <div class="mt-action-row">
                <button type="button" class="mt-btn-sec" id="mtCopyPhaseLog">📋 Copiar registro</button>
                <button type="button" class="mt-btn-sec" id="mtClearPhaseLog">${this.confirmClearLog ? 'Confirmar borrado' : '🗑️ Borrar registro'}</button>
              </div>
            </div>
            <div class="mt-list-row">
              <div><strong>Diagnóstico inicial</strong><small>3–4 preguntas visuales rápidas; nunca sobrescribe progreso guardado</small></div>
              <button type="button" class="mt-btn-sec" id="mtRepeatDiag">🧭 Repetir diagnóstico</button>
            </div>
            <div class="mt-list-row">
              <div><strong>Exportar reporte</strong><small>Historial completo en JSON</small></div>
              <button type="button" class="mt-btn-sec" id="mtExportJson">Descargar JSON</button>
            </div>
            <div class="mt-list-row">
              <div><strong>Reiniciar progreso</strong><small>Borra el dominio en este dispositivo</small></div>
              <button type="button" class="mt-btn-sec" id="mtResetBtn">${this.confirmReset ? 'Confirmar reinicio' : 'Reiniciar'}</button>
            </div>
          </div>
        </section>
      </div>
    `;

    container.querySelector('#mtLockParents')?.addEventListener('click', () => {
      sfxStep();
      this.parentGateUnlocked = false;
      this.setTab('lessons');
    });
    container.querySelectorAll('[data-go-skill]').forEach(b => b.addEventListener('click', () => this.setTab('practice', { skillId: b.dataset.goSkill })));
    container.querySelectorAll('[data-mins]').forEach(b => b.addEventListener('click', () => { engine.state.sessionMinutes = Number(b.dataset.mins); engine.save(); this.render(); }));
    container.querySelector('#mtPar3D')?.addEventListener('click', () => { engine.state.adaptiveIn3D = !engine.state.adaptiveIn3D; engine.save(); this.render(); });
    container.querySelectorAll('[data-vrate]').forEach(b => b.addEventListener('click', () => {
      engine.setVoiceRate(Number(b.dataset.vrate));
      this.applyAccessibilityPrefs();
      sfxStep();
      this.render();
      speakText('Así suena la voz del Profesor Voxel.', engine.state.voiceEnabled);
    }));
    container.querySelector('#mtParReadChoices')?.addEventListener('click', () => {
      engine.setReadChoices(!engine.state.readChoices);
      this.applyAccessibilityPrefs();
      sfxStep();
      this.render();
    });
    container.querySelector('#mtParLegible')?.addEventListener('click', () => {
      engine.setDyslexiaFont(!engine.state.dyslexiaFont);
      this.applyAccessibilityPrefs();
      sfxStep();
      this.render();
    });
    container.querySelector('#mtParFriendly')?.addEventListener('click', () => { engine.setFriendly3D(!engine.isFriendly3D()); this.render(); });
    container.querySelector('#mtCopyPhaseLog')?.addEventListener('click', async () => {
      const payload = phaseLog.formatExportText();
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(payload);
          copied = true;
        }
      } catch (_) {}
      if (!copied) {
        try {
          const ta = document.createElement('textarea');
          ta.value = payload;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          copied = document.execCommand('copy');
          ta.remove();
        } catch (_) {}
      }
      sfxStep();
      this.copyLogFeedback = copied ? '¡Copiado al portapapeles!' : 'No se pudo copiar automáticamente';
      this.confirmClearLog = false;
      this.render();
    });
    container.querySelector('#mtClearPhaseLog')?.addEventListener('click', () => {
      sfxStep();
      if (!this.confirmClearLog) {
        this.confirmClearLog = true;
        this.copyLogFeedback = '';
        this.render();
      } else {
        phaseLog.clear();
        this.confirmClearLog = false;
        this.copyLogFeedback = 'Registro borrado';
        this.render();
      }
    });
    container.querySelector('#mtRepeatDiag')?.addEventListener('click', () => {
      sfxStep();
      this.setTab('diagnostic');
    });
    container.querySelector('#mtExportJson')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(engine.getParentReport(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mathcraft-reporte-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
    container.querySelector('#mtResetBtn')?.addEventListener('click', () => {
      if (!this.confirmReset) { this.confirmReset = true; this.render(); }
      else { engine.resetAll(); this.confirmReset = false; this.render(); }
    });
  }

  renderSessionDone(container) {
    const acc = this.sessionSolved ? Math.round((this.sessionCorrect / this.sessionSolved) * 100) : 100;
    const practiced = Array.from(new Set(this.sessionSkills)).map(id => getSkillById(id).title);
    container.innerHTML = `
      <div class="mt-session-close">
        <div style="display:flex;justify-content:center">${renderTutorAvatar('celebrando', 80)}</div>
        <h2>¡Sesión completada!</h2>
        <p>Resolviste <strong class="mt-tabular">${this.sessionSolved}</strong> ejercicios con <strong class="mt-tabular">${acc}%</strong> de precisión.</p>
        ${practiced.length ? `<div class="mt-muted" style="margin-bottom:20px">Habilidades entrenadas: ${practiced.join(' · ')}</div>` : ''}
        <div class="mt-action-row" style="justify-content:center">
          <button type="button" class="mt-btn-pri" id="mtSessToWorld">Volver al mundo 3D</button>
          <button type="button" class="mt-btn-sec" id="mtSessContinue">Hacer otra sesión</button>
          <button type="button" class="mt-btn-sec" id="mtSessParents">Ver reporte</button>
        </div>
      </div>
    `;
    container.querySelector('#mtSessToWorld')?.addEventListener('click', () => { this.sessionStartTs = null; this.close(); });
    container.querySelector('#mtSessContinue')?.addEventListener('click', () => {
      this.sessionStartTs = Date.now();
      this.sessionSolved = 0;
      this.sessionCorrect = 0;
      this.sessionSkills = [];
      this.sessionGoalPending = false;
      this.setTab('lessons');
    });
    container.querySelector('#mtSessParents')?.addEventListener('click', () => this.setTab('parents'));
  }
}

export const studio = new TutorStudio();

// Puente global con el juego 3D de MathCraft
window.MathCraftTutor = {
  engine,
  studio,
  worldQuiz,
  phaseLog,
  open(tab = 'lessons', opts = {}) { studio.open(tab, opts); },
  close() { studio.close(); },
  isOpen() { return studio.isOpen || worldQuiz.isOpen(); },
  isStudioOpen() { return studio.isOpen; },
  isWorldQuizOpen() { return worldQuiz.isOpen(); },
  closeAny() {
    if (worldQuiz.isOpen()) worldQuiz.close({ cancelled: true, ok: false, answer: 0 });
    else if (studio.isOpen) studio.close();
  },
  shouldUseAdaptive3D() {
    return Boolean(engine.state.adaptiveIn3D);
  },
  isFriendly3D() {
    return engine.isFriendly3D();
  },
  setFriendly3D(val) {
    return engine.setFriendly3D(val);
  },
  getProfesorFriendlyGreeting() {
    return getProfesorFriendlyGreeting();
  },
  open3DChallenge(opts) {
    worldQuiz.openChallenge(opts);
  },
  // Respaldo para el quiz legado de index.html cuando adaptiveIn3D está desactivado
  record3DAnswer(q, { ok, ms = 5000, hints = 0 } = {}) {
    const sid = (q && q.skillId && SKILL_MAP[q.skillId]) ? q.skillId : engine.selectNextSkill().id;
    return engine.recordAttempt(sid, { ok: Boolean(ok), ms, hints, mode: 'world_3d', affectsMastery: true });
  },
  getHudSummary() {
    const next = engine.selectNextSkill();
    const st = engine.getSkillState(next.id);
    const pct = Math.round(st.mastery * 100);
    const star = st.endlessTier ? ` ★${st.endlessTier}` : '';
    const untilGold = 3 - ((engine.state.worldNotebooksCount || 0) % 3);
    return {
      skillTitle: next.title,
      masteryPct: pct,
      star,
      crystals: engine.state.crystals || 0,
      untilGold,
      adaptiveOn: Boolean(engine.state.adaptiveIn3D),
      friendly3D: engine.isFriendly3D(),
    };
  },
};
