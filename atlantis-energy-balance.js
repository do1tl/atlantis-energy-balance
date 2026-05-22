/**
 * Atlantis Energy Balance
 * Tages-Energiebilanz mit Soll/Ist-Werten und Effizienzanzeige
 * https://github.com/do1tl/atlantis-energy-balance
 */

// ── Konfigurationsfelder pro Stufe ────────────────────────────────────────────

const MAX_STAGES = 6;

const STAGE_FIELDS = [
  { key: 'icon',   label: 'Icon (Emoji)',        type: 'text'   },
  { key: 'name',   label: 'Name',                type: 'text'   },
  { key: 'entity', label: 'Ist-Sensor (kWh)',    type: 'entity' },
  { key: 'soll',   label: 'Soll-Wert (kWh)',     type: 'number' },
];

// ── Editor ────────────────────────────────────────────────────────────────────

class AtlantisEnergyBalanceEditor extends HTMLElement {
  constructor() {
    super();
    this._config = {};
    this._hass   = null;
    this._built  = false;
  }

  setConfig(config) {
    this._config = { ...config };
    if (this._built) this._updateValues();
    else this._build();
  }

  set hass(hass) {
    this._hass = hass;
    this.querySelectorAll('ha-entity-picker').forEach(p => { p.hass = hass; });
  }

  _build() {
    this._built = true;
    this.style.cssText = 'display:block;padding:4px 0';

    const inputStyle = `width:100%;padding:6px 8px;border:1px solid var(--divider-color);
                        border-radius:6px;background:var(--card-background-color);
                        color:var(--primary-text-color);font-size:13px;box-sizing:border-box`;

    const sep = (label) =>
      `<div style="font-size:11px;font-weight:700;letter-spacing:2px;
                   text-transform:uppercase;color:var(--primary-color);
                   margin:14px 0 6px;border-bottom:1px solid var(--divider-color);
                   padding-bottom:4px">${label}</div>`;

    const fieldHtml = (key, label, type, stageIdx) => {
      const dataKey = `stage${stageIdx}_${key}`;
      const lbl = `<label style="display:block;font-size:11px;font-weight:600;
                                  margin-bottom:3px;color:var(--secondary-text-color)">
                     ${label}</label>`;
      let input = '';
      if (type === 'entity') {
        input = `<ha-entity-picker data-key="${dataKey}" allow-custom-entity></ha-entity-picker>`;
      } else if (type === 'number') {
        input = `<input type="number" data-key="${dataKey}" step="0.1" min="0" style="${inputStyle}">`;
      } else {
        input = `<input type="text" data-key="${dataKey}" style="${inputStyle}">`;
      }
      return `<div style="margin-bottom:10px">${lbl}${input}</div>`;
    };

    let html = sep('Allgemein') +
      `<div style="margin-bottom:10px">
         <label style="display:block;font-size:11px;font-weight:600;margin-bottom:3px;color:var(--secondary-text-color)">Kartentitel</label>
         <input type="text" data-key="title" style="${inputStyle}">
       </div>`;

    for (let i = 1; i <= MAX_STAGES; i++) {
      html += sep(`Stufe ${i}`);
      STAGE_FIELDS.forEach(f => {
        html += fieldHtml(f.key, f.label, f.type, i);
      });
    }

    this.innerHTML = html;
    this._updateValues();
    this._attachListeners();
  }

  _updateValues() {
    this.querySelectorAll('[data-key]').forEach(el => {
      const key = el.dataset.key;
      const isEntity = el.tagName.toLowerCase() === 'ha-entity-picker';
      if (isEntity) {
        el.value = this._config[key] || '';
        if (this._hass) el.hass = this._hass;
      } else {
        el.value = this._config[key] !== undefined ? this._config[key] : '';
      }
    });
  }

  _attachListeners() {
    this.querySelectorAll('[data-key]').forEach(el => {
      const key = el.dataset.key;
      const isEntity  = el.tagName.toLowerCase() === 'ha-entity-picker';
      const isNumber  = el.type === 'number';
      el.addEventListener(isEntity ? 'value-changed' : 'change', e => {
        const val = isEntity ? e.detail.value
                  : isNumber ? (parseFloat(e.target.value) || 0)
                  : e.target.value;
        this._config = { ...this._config, [key]: val };
        this.dispatchEvent(new CustomEvent('config-changed', {
          detail: { config: this._config }, bubbles: true, composed: true,
        }));
      });
    });
  }
}

customElements.define('atlantis-energy-balance-editor', AtlantisEnergyBalanceEditor);

// ── Hauptkarte ────────────────────────────────────────────────────────────────

class AtlantisEnergyBalance extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  static getConfigElement() {
    return document.createElement('atlantis-energy-balance-editor');
  }

  static getStubConfig() {
    return {
      title: 'Energiebilanz heute',
      stage1_icon: '☀️', stage1_name: 'Solar',       stage1_entity: '', stage1_soll: 4.0,
      stage2_icon: '🔋', stage2_name: 'Batterie 1+2', stage2_entity: '', stage2_soll: 3.4,
      stage3_icon: '🔋', stage3_name: 'Batterie 3',   stage3_entity: '', stage3_soll: 1.0,
      stage4_icon: '⚡', stage4_name: 'Hoymiles DC',  stage4_entity: '', stage4_soll: 1.0,
      stage5_icon: '🏠', stage5_name: 'Shelly',       stage5_entity: '', stage5_soll: 0.9,
      stage6_icon: '',   stage6_name: '',              stage6_entity: '', stage6_soll: 0,
    };
  }

  setConfig(config) { this._config = config; this._hass && this._render(); }

  set hass(hass) {
    if (!this._relevantChange(hass)) { this._hass = hass; return; }
    this._hass = hass;
    this._render();
  }

  _relevantChange(newHass) {
    if (!this._hass || !this._config) return true;
    for (let i = 1; i <= MAX_STAGES; i++) {
      const eid = this._config[`stage${i}_entity`];
      if (!eid) continue;
      if (this._hass.states[eid]?.state !== newHass.states[eid]?.state) return true;
    }
    return false;
  }

  _val(entityId) {
    if (!entityId || !this._hass) return null;
    const s = this._hass.states[entityId];
    return s ? parseFloat(s.state) : null;
  }

  _fmtKwh(val) {
    if (val === null || isNaN(val)) return '–';
    return val >= 1 ? val.toFixed(2) + ' kWh' : (val * 1000).toFixed(0) + ' Wh';
  }

  _barColor(pct) {
    if (pct >= 90) return '#00c853';
    if (pct >= 60) return '#aeea00';
    if (pct >= 30) return '#ffab00';
    return '#ff3d00';
  }

  _render() {
    if (!this._config) return;

    const title = this._config.title || 'Energiebilanz heute';

    // Stufen sammeln
    const stages = [];
    for (let i = 1; i <= MAX_STAGES; i++) {
      const name = this._config[`stage${i}_name`];
      if (!name) continue;
      const icon   = this._config[`stage${i}_icon`]   || '';
      const entity = this._config[`stage${i}_entity`] || '';
      const soll   = parseFloat(this._config[`stage${i}_soll`]) || 0;
      const ist    = this._val(entity);
      stages.push({ icon, name, ist, soll });
    }

    // Effizienz = letzte Stufe ist / erste Stufe ist
    const firstIst = stages.length > 0 ? stages[0].ist : null;
    const lastIst  = stages.length > 0 ? stages[stages.length - 1].ist : null;
    const eff = (firstIst && lastIst && firstIst > 0)
      ? Math.round((lastIst / firstIst) * 100)
      : null;

    const stageRows = stages.map(s => {
      const pct     = (s.soll > 0 && s.ist !== null) ? Math.min(100, (s.ist / s.soll) * 100) : 0;
      const pctStr  = s.ist !== null ? pct.toFixed(0) + '%' : '–';
      const color   = this._barColor(pct);
      const istStr  = this._fmtKwh(s.ist);
      const sollStr = this._fmtKwh(s.soll);

      return `
        <div class="stage-row">
          <div class="stage-left">
            <span class="stage-icon">${s.icon}</span>
            <span class="stage-name">${s.name}</span>
          </div>
          <div class="stage-right">
            <div class="stage-values">
              <span class="stage-ist" style="color:${color}">${istStr}</span>
              <span class="stage-sep">/</span>
              <span class="stage-soll">${sollStr}</span>
              <span class="stage-pct" style="color:${color}">${pctStr}</span>
            </div>
            <div class="bar-wrap">
              <div class="bar-fill" style="width:${pct}%;background:${color}"></div>
            </div>
          </div>
        </div>`;
    }).join('');

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card { padding: 14px 16px 16px; }

        .card-title {
          font-size: 12px; font-weight: 700; letter-spacing: 2px;
          text-transform: uppercase; color: var(--secondary-text-color);
          margin-bottom: 14px;
        }

        .stage-row {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 10px;
        }

        .stage-left {
          display: flex;
          align-items: center;
          gap: 6px;
          min-width: 110px;
          flex-shrink: 0;
        }

        .stage-icon { font-size: 20px; line-height: 1; }
        .stage-name {
          font-size: 11px; font-weight: 700; letter-spacing: 1px;
          text-transform: uppercase; color: var(--secondary-text-color);
          white-space: nowrap;
        }

        .stage-right { flex: 1; }

        .stage-values {
          display: flex;
          align-items: baseline;
          gap: 4px;
          margin-bottom: 4px;
        }
        .stage-ist  { font-size: 14px; font-weight: 700; }
        .stage-sep  { font-size: 11px; color: var(--secondary-text-color); }
        .stage-soll { font-size: 11px; color: var(--secondary-text-color); }
        .stage-pct  { font-size: 11px; font-weight: 700; margin-left: auto; }

        .bar-wrap {
          width: 100%; height: 6px;
          background: rgba(128,128,128,0.2);
          border-radius: 3px; overflow: hidden;
        }
        .bar-fill {
          height: 100%; border-radius: 3px;
          transition: width .6s ease;
        }

        .divider {
          border: none;
          border-top: 1px solid var(--divider-color, rgba(128,128,128,0.2));
          margin: 10px 0;
        }

        .efficiency {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: 4px;
        }
        .eff-label {
          font-size: 11px; font-weight: 700; letter-spacing: 1px;
          text-transform: uppercase; color: var(--secondary-text-color);
        }
        .eff-val {
          font-size: 16px; font-weight: 700;
        }

        .updated {
          text-align: right; font-size: 10px;
          color: var(--secondary-text-color); opacity: .5; margin-top: 10px;
        }
      </style>

      <ha-card>
        <div class="card-title">${title}</div>

        ${stageRows}

        ${eff !== null ? `
          <hr class="divider">
          <div class="efficiency">
            <span class="eff-label">⚡ Gesamteffizienz</span>
            <span class="eff-val" style="color:${this._barColor(eff)}">${eff} %</span>
          </div>
        ` : ''}

        <div class="updated">
          ${new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}
        </div>
      </ha-card>
    `;
  }
}

customElements.define('atlantis-energy-balance', AtlantisEnergyBalance);

window.customCards = window.customCards || [];
window.customCards.push({
  type:        'atlantis-energy-balance',
  name:        'Atlantis Energy Balance',
  description: 'Tages-Energiebilanz mit Soll/Ist-Werten und Effizienzanzeige',
  preview:     false,
  documentationURL: 'https://github.com/do1tl/atlantis-energy-balance',
});

console.info(
  '%c ATLANTIS-ENERGY-BALANCE %c v1.0.0',
  'background:#1976d2;color:#fff;font-weight:700;padding:2px 6px;border-radius:3px 0 0 3px',
  'background:#333;color:#fff;padding:2px 6px;border-radius:0 3px 3px 0',
);
