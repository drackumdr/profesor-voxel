// Playground Libre — Exploración sin cronómetro, sin puntaje, sin cristales ni barra de progreso
// Regla estricta: NUNCA modifica el dominio ni las cajas Leitner.
// En Etapa 3a, Cajas de Valor Posicional usa directamente tutor/engines/fusion-engine.js en modo 'free'.
// Cuadrícula de Grupos y Pizza/Barra siguen usando minigames.js en modo freePlay hasta las Etapas 3b y 3c.

import { createFusionEngine } from './engines/fusion-engine.js';
import { mountMinigame } from './minigames.js';
import { renderTutorAvatar, sfxStep, speakText, stopSpeech, spawnParticles } from './feedback.js';

export const PLAYGROUND_TABLES = [
  {
    id: 'place_value',
    icon: '🧲',
    title: 'Cajas de Valor Posicional',
    short: 'Imán 10→1 y explosión 1→10',
    speech: 'Mesa libre: Cajas de Valor Posicional con imán y explosión.',
    defaultSkillId: 'pv_hundreds',
  },
  {
    id: 'array_grid',
    icon: '✂️',
    title: 'Cuadrícula de Grupos',
    short: 'Arrastra filas y corta con tijera',
    speech: 'Mesa libre: Cuadrícula de Grupos con tijera.',
    defaultSkillId: 'mul_groups',
  },
  {
    id: 'fraction_cut',
    icon: '🍕',
    title: 'Pizza y Barra',
    short: 'Corta con cuchillo y explora partes',
    speech: 'Mesa libre: Pizza y Barra de Fracciones con cuchillo.',
    defaultSkillId: 'frac_unit',
  },
];

export function getPlaygroundTable(tableId) {
  return PLAYGROUND_TABLES.find(t => t.id === tableId) || PLAYGROUND_TABLES[0];
}

function mountFreeFusionTable(host, isVoiceEnabled) {
  let mood = 'explica';
  let msg = 'Mesa libre: pon o arrastra bloques, junta 10 para usar el Imán 10→1 o desagrupa 1→10.';

  host.innerHTML = `
    <div class="mt-mg mt-pv-game mt-freeplay">
      <div class="mt-mg-head">
        <div class="mt-tutor-row" id="mtPgFusionHead"></div>
      </div>
      <div id="mtPgFusionStage"></div>
      <div class="mt-mg-foot">
        <div class="mt-mg-total">Total en cajas: <strong class="mt-tabular" id="mtPgFusionTotal">18</strong></div>
        <div class="mt-action-row">
          <button type="button" class="mt-btn-sec" id="mtPgFusionClear">🧹 Limpiar mesa</button>
        </div>
      </div>
    </div>
  `;

  function syncHead() {
    const head = host.querySelector('#mtPgFusionHead');
    if (head) {
      head.innerHTML = `${renderTutorAvatar(mood, 54)}<div class="mt-speech">${msg}</div>`;
    }
  }

  const stage = host.querySelector('#mtPgFusionStage');
  const fusion = createFusionEngine(stage, {
    mode: 'free',
    showHundreds: true,
    showSymbols: true,
    initialState: { h: 0, t: 1, o: 8 },
    onChange: (st) => {
      const totEl = host.querySelector('#mtPgFusionTotal');
      if (totEl) totEl.textContent = String(st.total);
    },
    onFuse: ({ from, targetEl, particleColor }) => {
      mood = 'feliz';
      if (from === 'o') msg = '¡Imán activado! 10 unidades se fusionaron en 1 decena.';
      else if (from === 't') msg = '¡10 decenas se fusionaron en 1 centena!';
      else msg = '¡10 centenas se fusionaron en 1 millar!';
      speakText(msg, Boolean(isVoiceEnabled()));
      spawnParticles(targetEl, particleColor, 16);
      syncHead();
    },
    onExplode: ({ from }) => {
      mood = 'animado';
      if (from === 't') msg = 'Desagrupaste 1 decena en 10 unidades (así funciona el préstamo en la resta).';
      else if (from === 'h') msg = 'Desagrupaste 1 centena en 10 decenas.';
      else msg = 'Desagrupaste 1 millar en 10 centenas.';
      syncHead();
    },
  });

  host.querySelector('#mtPgFusionClear')?.addEventListener('click', () => {
    fusion.clear({ silent: true });
    sfxStep();
    mood = 'explica';
    msg = 'Mesa limpia. Agrega o arrastra bloques para probar el Imán 10→1 y la explosión 1→10.';
    const totEl = host.querySelector('#mtPgFusionTotal');
    if (totEl) totEl.textContent = '0';
    syncHead();
  });

  syncHead();
  return () => {
    fusion.destroy();
    stopSpeech();
  };
}

export function mountPlayground(container, opts = {}) {
  const {
    initialTable = 'place_value',
    isVoiceEnabled = () => true,
    onSelectTable = null,
  } = opts;

  let activeTable = getPlaygroundTable(initialTable).id;
  let cleanupTable = null;

  function clearTable() {
    if (cleanupTable) {
      cleanupTable();
      cleanupTable = null;
    }
  }

  function render() {
    clearTable();
    const cur = getPlaygroundTable(activeTable);
    container.innerHTML = `
      <section class="mt-pg-shell" aria-label="Playground de exploración libre">
        <div class="mt-pg-banner">
          <div>
            <h2>🧩 Playground Libre</h2>
            <p class="mt-muted">Explora, agrupa y corta a tu ritmo. Aquí no hay reloj, puntos ni errores.</p>
          </div>
        </div>

        <div class="mt-pg-picker" role="tablist" aria-label="Mesas libres">
          ${PLAYGROUND_TABLES.map(t => `
            <button type="button" role="tab" aria-selected="${t.id === activeTable ? 'true' : 'false'}" class="mt-pg-card ${t.id === activeTable ? 'active' : ''}" data-pg-table="${t.id}">
              <span class="mt-pg-icon" aria-hidden="true">${t.icon}</span>
              <span class="mt-pg-copy">
                <strong>${t.title}</strong>
                <small>${t.short}</small>
              </span>
            </button>
          `).join('')}
        </div>

        <div id="mtPgHost"></div>
      </section>
    `;

    container.querySelectorAll('[data-pg-table]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextId = btn.dataset.pgTable;
        const table = getPlaygroundTable(nextId);
        sfxStep();
        speakText(table.speech, Boolean(isVoiceEnabled()));
        activeTable = table.id;
        onSelectTable?.(table.id);
        render();
      });
    });

    const host = container.querySelector('#mtPgHost');
    if (cur.id === 'place_value') {
      cleanupTable = mountFreeFusionTable(host, isVoiceEnabled);
    } else {
      cleanupTable = mountMinigame(host, cur.id, cur.defaultSkillId, {
        freePlay: true,
      });
    }
  }

  render();
  return () => {
    clearTable();
    stopSpeech();
  };
}
