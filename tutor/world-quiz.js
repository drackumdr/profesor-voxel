// Cuaderno Tutor Integrado en el Mundo 3D — Reemplaza las operaciones simples del juego
// Enseña antes de preguntar si la habilidad es nueva, integra tableros visuales animados,
// pistas escalonadas y lanza Cuadernos Reto Dorados (minijuego manipulativo exprés 2x) cada 3 cuadernos.

import { getSkillById, BRANCH_MAP } from './skills.js';
import { engine } from './engine.js';
import {
  COL_FULL,
  renderVisualBoard,
  createVerticalWorkpad,
  bindVerticalWorkpadEvents,
  diagnoseVerticalMistake,
} from './cycle.js';
import { mountMinigame, MINIGAME_META } from './minigames.js';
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

class WorldQuizOverlay {
  constructor() {
    this.el = null;
    this.openFlag = false;
    this.cleanupFn = null;
    this.onResolve = null;
  }

  ensureMounted() {
    if (this.el) return;
    const div = document.createElement('div');
    div.id = 'mtWorldQuiz';
    div.setAttribute('role', 'dialog');
    div.setAttribute('aria-label', 'Cuaderno Tutor 3D');
    document.body.appendChild(div);
    this.el = div;
  }

  isOpen() {
    return this.openFlag;
  }

  close(cancelResult = null) {
    if (!this.openFlag) return;
    this.openFlag = false;
    if (this.cleanupFn) { this.cleanupFn(); this.cleanupFn = null; }
    stopSpeech();
    this.el?.classList.remove('open');
    const cb = this.onResolve;
    this.onResolve = null;
    if (cb && cancelResult) cb(cancelResult);
  }

  // Abre un Cuaderno / Duelo / Tienda completamente impulsado por el Tutor Adaptativo
  openChallenge({ context = 'notebook', title = null, onResolve, onOpenAcademy }) {
    this.ensureMounted();
    if (this.cleanupFn) { this.cleanupFn(); this.cleanupFn = null; }
    this.openFlag = true;
    this.onResolve = onResolve;
    this.el.classList.add('open');

    const skill = engine.selectNextSkill();
    const st = engine.getSkillState(skill.id);
    const branch = BRANCH_MAP[skill.branch];

    if (context === 'notebook') {
      engine.state.worldNotebooksCount = (engine.state.worldNotebooksCount || 0) + 1;
      engine.save();
    }

    // Cada 3er cuaderno en el mundo 3D: Cuaderno Reto Dorado (minijuego manipulativo exprés 2x)
    const isGoldenMinigame =
      context === 'notebook' &&
      st.phaseDone.show &&
      engine.state.worldNotebooksCount % 3 === 0;

    if (isGoldenMinigame) {
      this.renderGoldenMinigame(skill, branch, onOpenAcademy);
      return;
    }

    // Si es una habilidad nueva en cuaderno normal, enseñar primero (Mostrar 2 pasos) antes de preguntar
    const prob = engine.generateProblem(skill.id);
    const teachFirst = context === 'notebook' && !st.phaseDone.show;
    this.renderAdaptiveQuestion({ context, title, skill, branch, prob, teachFirst, onOpenAcademy });
  }

  renderGoldenMinigame(skill, branch, onOpenAcademy) {
    const meta = MINIGAME_META[skill.minigame] || MINIGAME_META.race;
    this.el.innerHTML = `
      <div class="mt-wq-card golden">
        <div class="mt-wq-top">
          <div class="mt-wq-title">
            <span style="color:#facc15;font-weight:700">★ CUADERNO RETO DORADO (2× Puntos)</span>
            <span aria-hidden="true">·</span>
            <span>${skill.title}</span>
            <span aria-hidden="true">·</span>
            <span class="mt-muted">${meta.title}</span>
          </div>
          <div class="mt-wq-top-btns">
            <button type="button" class="mt-inline-toggle" id="mtWqAcademy">Academia</button>
            <button type="button" class="mt-btn-ghost" id="mtWqCancel" title="Cerrar (Esc)">✕</button>
          </div>
        </div>
        <div id="mtWqMgHost"></div>
      </div>
    `;

    this.el.querySelector('#mtWqCancel')?.addEventListener('click', () => {
      this.close({ cancelled: true, ok: false, answer: 0, skillId: skill.id });
    });
    this.el.querySelector('#mtWqAcademy')?.addEventListener('click', () => {
      this.close({ cancelled: true, ok: false, answer: 0, skillId: skill.id });
      onOpenAcademy?.(skill.id);
    });

    const host = this.el.querySelector('#mtWqMgHost');
    this.cleanupFn = mountMinigame(host, skill.minigame, skill.id, {
      quickMode: true,
      onComplete: ({ ok }) => {
        this.close({
          cancelled: false,
          ok: Boolean(ok),
          bonus: true,
          answer: 0,
          skillId: skill.id,
          skillTitle: skill.title,
        });
      },
    });
  }

  renderAdaptiveQuestion({ context, title, skill, branch, prob, teachFirst, onOpenAcademy }) {
    let activeSkill = skill;
    let activeBranch = branch;
    let activeProb = prob;
    let mode = teachFirst ? 'teach' : 'solve'; // 'teach' | 'solve' | 'review'
    let teachProb = teachFirst ? engine.generateProblem(activeSkill.id) : null;
    let teachStep = 0;
    let inputVal = '';
    let workpad = activeProb.vertical ? createVerticalWorkpad(activeProb) : null;
    let hintLevel = 0;
    let mood = 'animado';

    const makeSolveIntro = (p) => (p.vertical
      ? (p.op === '−'
        ? `${p.prompt}. Empieza por Unidades y usa el botón de pedir prestado si lo necesitas.`
        : `${p.prompt}. Empieza por Unidades y toca "Llevo 1" para subirlo a Decenas o Centenas.`)
      : `${p.prompt}. Si necesitas ayuda, pide una pista.`);

    let solveIntro = makeSolveIntro(activeProb);
    let speech = teachFirst
      ? `¡Habilidad nueva! Mira rápido cómo funciona ${activeSkill.title} y luego resuelves el cuaderno.`
      : solveIntro;
    let startTs = performance.now();
    let solvedResult = null;

    const resetForRetry = (freshProblem = false, nextSkillId = null) => {
      if (nextSkillId && getSkillById(nextSkillId)) {
        activeSkill = getSkillById(nextSkillId);
        activeBranch = BRANCH_MAP[activeSkill.branch] || activeBranch;
      }
      if (freshProblem) {
        activeProb = engine.generateProblem(activeSkill.id);
      }
      workpad = activeProb.vertical ? createVerticalWorkpad(activeProb) : null;
      inputVal = '';
      hintLevel = 0;
      teachStep = 0;
      solvedResult = null;
      mode = 'solve';
      mood = 'animado';
      solveIntro = makeSolveIntro(activeProb);
      speech = freshProblem
        ? `¡Muy bien! Ahora aplica lo que vimos: ${solveIntro}`
        : `¡Inténtalo de nuevo! ${solveIntro}`;
      startTs = performance.now();
      speakText(speech, engine.state.voiceEnabled);
      render();
    };

    speakText(teachFirst ? (teachProb.steps[0]?.speech || speech) : speech, engine.state.voiceEnabled);

    const submitSolve = () => {
      if (mode !== 'solve') return;
      if (workpad) {
        const missing = workpad.getMissingCol();
        if (missing !== null) {
          workpad.selectCol(missing);
          sfxNeutral();
          mood = 'pensando';
          speech = `Te falta escribir el dígito en la columna de ${COL_FULL[missing]}.`;
          speakText(speech, engine.state.voiceEnabled);
          render();
          return;
        }
      }
      const rawStr = workpad ? workpad.getAnswerString() : inputVal;
      if (!rawStr.length) return;
      const val = parseInt(rawStr, 10);
      const ms = Math.max(400, performance.now() - startTs);
      const ok = val === activeProb.answer;
      const evalRes = engine.recordAttempt(activeSkill.id, {
        ok,
        ms,
        hints: hintLevel,
        mode: context === 'notebook' ? 'world_3d' : context,
      });

      if (ok) {
        sfxSuccess();
        mood = 'celebrando';
        spawnParticles(this.el.querySelector('.mt-wq-board'), '#4ade80', 18);
        if (evalRes.tierUp || evalRes.action === 'level_up') sfxLevelUp();
        const missionNote = evalRes.completedMissions?.length ? ` · ¡Misión cumplida!` : '';
        const masterNote = evalRes.tierUp
          ? `¡Subiste a Maestría ★${evalRes.endlessTier}!`
          : `Dominio ${Math.round(evalRes.mastery * 100)}%`;
        speech = `¡Exacto! ${activeProb.text} = ${activeProb.answer}. ${masterNote}${missionNote}`;
        speakText('¡Correcto!', engine.state.voiceEnabled);
        solvedResult = { ok: true, answer: activeProb.answer, skillId: activeSkill.id, skillTitle: activeSkill.title, bonus: evalRes.fast, evalRes };
        render();
        setTimeout(() => this.close({ cancelled: false, ...solvedResult }), 620);
      } else {
        // Al fallar en 3D: diagnóstico sin castigo en Modo Explorador Amigable (sin regalar respuesta ni saltar aprendizaje)
        sfxNeutral();
        mood = 'pensando';
        mode = 'review';
        const friendly = engine.isFriendly3D();
        teachStep = friendly ? -1 : 0;
        solvedResult = { ok: false, given: val, answer: activeProb.answer, skillId: activeSkill.id, skillTitle: activeSkill.title, evalRes };
        const diag = diagnoseVerticalMistake(activeProb, val);
        const preMsg = evalRes.action === 'step_back' && evalRes.recommendation
          ? ` Después reforzaremos "${getSkillById(evalRes.recommendation).title}".`
          : '';
        if (friendly) {
          const gentleHint = activeProb.hints?.[0] || 'Revisemos juntos cómo se construye paso a paso.';
          speech = diag
            ? `Casi, escribiste ${val}. ${diag} ¿Lo intentas otra vez o lo vemos paso a paso?${preMsg}`
            : `Casi, escribiste ${val}. Pista: ${gentleHint} ¿Lo intentas otra vez o lo vemos paso a paso?${preMsg}`;
          speakText(diag || `Casi. ${gentleHint} Puedes intentarlo otra vez o ver la explicación paso a paso.`, engine.state.voiceEnabled);
        } else {
          speech = diag
            ? `Respondiste ${val}, la respuesta era ${activeProb.answer}. ${diag}${preMsg}`
            : `Respondiste ${val}, la respuesta era ${activeProb.answer}. Mira paso a paso cómo se hace.${preMsg}`;
          speakText(diag || `La respuesta era ${activeProb.answer}. Veamos cómo se resuelve.`, engine.state.voiceEnabled);
        }
        render();
      }
    };

    const handlePad = (k) => {
      if (mode !== 'solve') return;
      if (workpad) {
        if (k === 'del') {
          workpad.backspace();
          sfxStep();
          render();
        } else if (k === 'enter') {
          submitSolve();
        } else if (/^[0-9]$/.test(k)) {
          workpad.inputDigit(k);
          sfxStep();
          render();
        }
        return;
      }

      if (k === 'del') inputVal = inputVal.slice(0, -1);
      else if (k === 'enter') { submitSolve(); return; }
      else if (k === '-' && !inputVal.length) inputVal = '-';
      else if (/^[0-9]$/.test(k) && inputVal.length < 6) {
        inputVal += k;
        sfxStep();
      }
      const disp = this.el.querySelector('#mtWqDisp');
      if (disp) disp.textContent = inputVal || '?';
    };

    const onKey = (e) => {
      if (!this.openFlag) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (mode === 'review' && solvedResult && !engine.isFriendly3D()) this.close({ cancelled: false, ...solvedResult });
        else this.close({ cancelled: true, ok: false, answer: activeProb.answer, skillId: activeSkill.id });
        return;
      }
      if (mode === 'solve') {
        if (e.key >= '0' && e.key <= '9') { e.preventDefault(); e.stopImmediatePropagation(); handlePad(e.key); }
        else if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); handlePad('del'); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); handlePad('enter'); }
        else if (workpad && e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopImmediatePropagation();
          workpad.selectCol(Math.min(workpad.W - 1, workpad.activeCol + 1));
          render();
        } else if (workpad && e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopImmediatePropagation();
          workpad.selectCol(Math.max(0, workpad.activeCol - 1));
          render();
        } else if (workpad && (e.key === 'ArrowUp' || e.key === '+')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.el.querySelector('.mt-carry-cta')?.click();
        }
      } else if (mode === 'teach' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.el.querySelector('#mtWqTeachNext')?.click();
      } else if (mode === 'review' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.el.querySelector('#mtWqReviewNext')?.click();
      }
    };
    window.addEventListener('keydown', onKey, true);
    this.cleanupFn = () => window.removeEventListener('keydown', onKey, true);

    const render = () => {
      const curSt = engine.getSkillState(activeSkill.id);
      const pct = Math.round(curSt.mastery * 100);
      const starTxt = curSt.endlessTier ? ` ★${curSt.endlessTier}` : '';
      const heading = title || (context === 'boss' ? 'DUELO CON EL JEFE' : context === 'shop' ? 'DESAFÍO DE DON CÁLCULO' : 'CUADERNO TUTOR');
      const friendly = engine.isFriendly3D();

      let bodyHtml = '';
      if (mode === 'teach') {
        const isLast = teachStep >= teachProb.steps.length - 1;
        bodyHtml = `
          <div class="mt-wq-grid">
            <div class="mt-wq-board">
              <div class="mt-tutor-row">
                ${renderTutorAvatar('animado', 56)}
                <div class="mt-speech">${teachProb.steps[teachStep]?.speech || speech}</div>
              </div>
              ${renderVisualBoard(teachProb, teachStep, { animateCarry: true })}
            </div>
            <div class="mt-wq-side">
              <div class="mt-step-strip">
                ${teachProb.steps.map((s, i) => `
                  <div class="mt-step-dot ${i === teachStep ? 'active' : i < teachStep ? 'done' : ''}">
                    <span>${i + 1}</span><p>${s.short}</p>
                  </div>
                `).join('')}
              </div>
              <div class="mt-action-row">
                <button type="button" class="mt-btn-pri" id="mtWqTeachNext">${isLast ? '¡Ahora el cuaderno!' : 'Siguiente paso'}</button>
                <button type="button" class="mt-btn-sec" id="mtWqTeachSkip">Saltar a resolver</button>
              </div>
            </div>
          </div>
        `;
      } else if (mode === 'review') {
        const inPreReveal = friendly && teachStep < 0;
        const isLast = !inPreReveal && teachStep >= activeProb.steps.length - 1;
        const reviewSpeech = inPreReveal
          ? speech
          : (teachStep === 0 && !friendly ? speech : (activeProb.steps[teachStep]?.speech || speech));
        const reviewBoardHtml = inPreReveal
          ? renderVisualBoard(activeProb, 0, { overrideRes: [], hideMarks: true })
          : renderVisualBoard(activeProb, teachStep, { animateCarry: true });

        bodyHtml = `
          <div class="mt-wq-grid">
            <div class="mt-wq-board">
              <div class="mt-tutor-row">
                ${renderTutorAvatar('pensando', 56)}
                <div class="mt-speech">${reviewSpeech}</div>
              </div>
              ${reviewBoardHtml}
            </div>
            <div class="mt-wq-side">
              ${inPreReveal ? `
                <div class="mt-hints-box" style="width:100%">
                  <div><strong>Sin prisa:</strong> En Modo Explorador Amigable puedes intentar de nuevo o mirar la explicación paso a paso.</div>
                </div>
                <div class="mt-action-row">
                  <button type="button" class="mt-btn-pri" id="mtWqRetrySame">Reintentar ahora</button>
                  <button type="button" class="mt-btn-sec" id="mtWqReviewNext">Ver paso a paso</button>
                </div>
              ` : `
                <div class="mt-step-strip">
                  ${activeProb.steps.map((s, i) => `
                    <div class="mt-step-dot ${i === teachStep ? 'active' : i < teachStep ? 'done' : ''}">
                      <span>${i + 1}</span><p>${s.short}</p>
                    </div>
                  `).join('')}
                </div>
                <div class="mt-action-row">
                  <button type="button" class="mt-btn-pri" id="mtWqReviewNext">${
                    isLast
                      ? (friendly ? '¡Ahora intento uno nuevo!' : 'Entendido, volver al 3D')
                      : 'Siguiente paso'
                  }</button>
                  <button type="button" class="mt-btn-sec" id="mtWqPracticeNow">Practicar en Academia</button>
                </div>
              `}
            </div>
          </div>
        `;
      } else {
        const hintsVisible = activeProb.hints.slice(0, hintLevel);
        const dispTxt = workpad ? workpad.getDisplayText() : (inputVal || '?');
        const boardHtml = workpad
          ? renderVisualBoard(activeProb, 0, { workpad, animateCarry: true })
          : renderVisualBoard(activeProb, 0, { overrideRes: [], hideMarks: true });
        bodyHtml = `
          <div class="mt-wq-grid">
            <div class="mt-wq-board">
              <div class="mt-tutor-row">
                ${renderTutorAvatar(mood, 56)}
                <div class="mt-speech">${speech}</div>
              </div>
              ${boardHtml}
              ${hintsVisible.length ? `<div class="mt-hints-box" style="width:100%;margin-top:8px">${hintsVisible.map((h, i) => `<div><strong>Pista ${i + 1}:</strong> ${h}</div>`).join('')}</div>` : ''}
            </div>
            <div class="mt-wq-side">
              ${workpad ? `<div class="mt-solo-meta">Escribiendo en <strong>${COL_FULL[workpad.activeCol] || 'Unidades'}</strong></div>` : ''}
              <div class="mt-input-display" id="mtWqDisp">${dispTxt}</div>
              <div class="mt-pad-grid">
                ${['1','2','3','4','5','6','7','8','9','del','0','enter'].map(k =>
                  `<button type="button" class="mt-pkey ${k === 'enter' ? 'ok' : k === 'del' ? 'del' : ''}" data-k="${k}">${k === 'del' ? '⌫' : k === 'enter' ? 'Enviar' : k}</button>`
                ).join('')}
              </div>
              <div class="mt-action-row" style="margin-top:10px">
                <button type="button" class="mt-btn-sec" id="mtWqHint" ${hintLevel >= activeProb.hints.length ? 'disabled' : ''}>Pista (${hintLevel}/${activeProb.hints.length})</button>
                <button type="button" class="mt-btn-sec" id="mtWqSeeTeach">Ver ejemplo</button>
              </div>
            </div>
          </div>
        `;
      }

      this.el.innerHTML = `
        <div class="mt-wq-card">
          <div class="mt-wq-top">
            <div class="mt-wq-title">
              <strong>${heading}</strong>
              <span aria-hidden="true">·</span>
              <span style="color:${activeBranch.color};font-weight:600">${activeSkill.title}</span>
              <span aria-hidden="true">·</span>
              <span class="mt-tabular mt-muted">Dominio ${pct}%${starTxt}</span>
            </div>
            <div class="mt-wq-top-btns">
              <button type="button" class="mt-inline-toggle ${engine.state.voiceEnabled ? 'on' : ''}" id="mtWqVoice">${engine.state.voiceEnabled ? '🔊 Voz' : '🔇 Voz'}</button>
              ${context === 'notebook' ? `<button type="button" class="mt-inline-toggle" id="mtWqAcademy">Mapa</button>` : ''}
              <button type="button" class="mt-btn-ghost" id="mtWqCancel" title="Cerrar (Esc)">✕</button>
            </div>
          </div>
          ${bodyHtml}
        </div>
      `;

      // Bind interactivo de llevadas, préstamos y columnas en modo solve
      if (mode === 'solve' && workpad) {
        bindVerticalWorkpadEvents(this.el.querySelector('.mt-wq-board'), workpad, {
          onChange: () => render(),
          onCarryAction: (res) => {
            sfxStep();
            if (res.val > 0) spawnParticles(this.el.querySelector('.mt-vboard'), '#facc15', 10);
            speech = res.message;
            speakText(res.message, engine.state.voiceEnabled);
            render();
          },
          onBorrowAction: (res) => {
            if (res.blocked) sfxNeutral();
            else {
              sfxStep();
              if (res.active) spawnParticles(this.el.querySelector('.mt-vboard'), '#fb923c', 10);
            }
            speech = res.message;
            speakText(res.message, engine.state.voiceEnabled);
            render();
          },
        });
      }

      this.el.querySelector('#mtWqVoice')?.addEventListener('click', () => {
        engine.state.voiceEnabled = !engine.state.voiceEnabled;
        if (!engine.state.voiceEnabled) stopSpeech();
        engine.save();
        render();
      });
      this.el.querySelector('#mtWqCancel')?.addEventListener('click', () => {
        if (mode === 'review' && solvedResult && !engine.isFriendly3D()) this.close({ cancelled: false, ...solvedResult });
        else this.close({ cancelled: true, ok: false, answer: activeProb.answer, skillId: activeSkill.id });
      });
      this.el.querySelector('#mtWqAcademy')?.addEventListener('click', () => {
        this.close({ cancelled: true, ok: false, answer: activeProb.answer, skillId: activeSkill.id });
        onOpenAcademy?.(activeSkill.id);
      });
      this.el.querySelector('#mtWqTeachNext')?.addEventListener('click', () => {
        if (teachStep < teachProb.steps.length - 1) {
          teachStep += 1;
          sfxStep();
          speakText(teachProb.steps[teachStep]?.speech || '', engine.state.voiceEnabled);
          render();
        } else {
          engine.markPhaseDone(activeSkill.id, 'show');
          mode = 'solve';
          startTs = performance.now();
          speech = `¡Tu turno! ${solveIntro}`;
          speakText(speech, engine.state.voiceEnabled);
          render();
        }
      });
      this.el.querySelector('#mtWqTeachSkip')?.addEventListener('click', () => {
        engine.markPhaseDone(activeSkill.id, 'show');
        mode = 'solve';
        startTs = performance.now();
        speech = solveIntro;
        render();
      });
      this.el.querySelector('#mtWqSeeTeach')?.addEventListener('click', () => {
        teachProb = engine.generateProblem(activeSkill.id);
        teachStep = 0;
        mode = 'teach';
        speakText(teachProb.steps[0]?.speech || '', engine.state.voiceEnabled);
        render();
      });
      this.el.querySelector('#mtWqHint')?.addEventListener('click', () => {
        if (hintLevel < activeProb.hints.length) {
          hintLevel += 1;
          mood = 'pensando';
          sfxStep();
          speech = `Pista ${hintLevel}: ${activeProb.hints[hintLevel - 1]}`;
          speakText(activeProb.hints[hintLevel - 1], engine.state.voiceEnabled);
          render();
        }
      });
      this.el.querySelectorAll('.mt-pkey').forEach(b => b.addEventListener('click', () => handlePad(b.dataset.k)));
      this.el.querySelector('#mtWqRetrySame')?.addEventListener('click', () => {
        sfxStep();
        resetForRetry(false);
      });
      this.el.querySelector('#mtWqReviewNext')?.addEventListener('click', () => {
        if (teachStep < activeProb.steps.length - 1) {
          teachStep += 1;
          sfxStep();
          speakText(activeProb.steps[teachStep]?.speech || '', engine.state.voiceEnabled);
          render();
        } else if (engine.isFriendly3D()) {
          sfxStep();
          const nextSkillId = solvedResult?.evalRes?.action === 'step_back' && solvedResult.evalRes.recommendation
            ? solvedResult.evalRes.recommendation
            : activeSkill.id;
          resetForRetry(true, nextSkillId);
        } else {
          this.close({ cancelled: false, ...solvedResult });
        }
      });
      this.el.querySelector('#mtWqPracticeNow')?.addEventListener('click', () => {
        const targetId = solvedResult?.evalRes?.action === 'step_back' && solvedResult.evalRes.recommendation
          ? solvedResult.evalRes.recommendation
          : activeSkill.id;
        this.close({ cancelled: true, ok: false, answer: activeProb.answer, skillId: activeSkill.id });
        onOpenAcademy?.(targetId, 'practice');
      });
    };

    render();
  }
}

export const worldQuiz = new WorldQuizOverlay();
