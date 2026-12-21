/* The decision card: opens over the reticle when a fault stops the order.
   The copilot's pick is marked, every option shows its cost, days and confidence. */
import { AUTOPILOT_MS, HOLD_MS_PER_DAY, money, type ActiveFault, type Sim } from '../sim/engine';
import { esc } from './svg';

const SEV_WORD = { warning: 'Warning', caution: 'Caution', advisory: 'Advisory' } as const;

export class Decision {
  onChoose: (key: string) => void = () => {};
  private root: HTMLDivElement;
  private shown: ActiveFault | null = null;
  private ring: SVGCircleElement | null = null;
  private hold: HTMLElement | null = null;
  private count: HTMLElement | null = null;
  private openT = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'decision';
    this.root.hidden = true;
    host.appendChild(this.root);
  }

  get open() { return !this.root.hidden; }
  showing(a: ActiveFault) { return this.shown === a; }

  show(sim: Sim, a: ActiveFault) {
    this.shown = a;
    this.openT = 0;
    const d = a.def;
    const opts = a.options.map((v) => {
      const o = v.opt;
      const pick = o.key === a.aiKey;
      const cost = v.cost > 0 ? '−' + money(v.cost) : '$0';
      return `<button type="button" class="opt${pick ? ' pick' : ''}" data-key="${o.key}">
        <span class="o-key">${o.key}</span>
        <span class="o-body"><span class="o-label">${esc(o.label)}${pick ? '<em>Copilot pick</em>' : ''}</span><span class="o-detail">${esc(o.detail)}</span></span>
        <span class="o-num"><b>${cost}</b><small>margin</small></span>
        <span class="o-num"><b>${o.days ? '+' + o.days : '0'}</b><small>days</small></span>
        <span class="o-num conf"><b>${o.conf}%</b><small>lands it</small></span>
      </button>`;
    }).join('');
    this.root.className = 'sev-' + d.severity;
    this.root.innerHTML = `<div class="card">
      <header><span class="sev">${SEV_WORD[d.severity]}</span><span class="code">${esc(d.code)}</span><span class="hold" id="dcHold"></span></header>
      <h2>${esc(d.title)}</h2>
      <p class="body">${esc(sim.fill(d.body))}</p>
      <div class="opts">${opts}</div>
      <footer>
        <svg class="cd" viewBox="-22 -22 44 44" aria-hidden="true"><circle r="18" class="cd-base"/><circle r="18" class="cd-ring" pathLength="1" transform="rotate(-90)"/></svg>
        <div class="why"><b>Why ${a.aiKey}</b> ${a.reasons.map(esc).join(' ')}</div>
        <div class="keys" id="dcKeys"></div>
      </footer>
    </div>`;
    this.root.hidden = false;
    this.root.classList.remove('closing');
    this.ring = this.root.querySelector('.cd-ring');
    this.hold = this.root.querySelector('#dcHold');
    this.count = this.root.querySelector('#dcKeys');
    this.root.querySelectorAll<HTMLButtonElement>('.opt').forEach((b) => b.addEventListener('click', () => this.onChoose(b.dataset.key!)));
  }

  /* the chosen row lights, then the card folds away */
  close(key?: string) {
    if (this.root.hidden) return;
    if (key) this.root.querySelector(`.opt[data-key="${key}"]`)?.classList.add('chosen');
    this.root.classList.add('closing');
    this.shown = null;
    window.setTimeout(() => { if (!this.shown) { this.root.hidden = true; this.root.innerHTML = ''; } }, 900);
  }

  hideNow() { this.shown = null; this.root.hidden = true; this.root.innerHTML = ''; }

  frame(dt: number, sim: Sim) {
    const a = this.shown;
    if (!a || sim.active !== a) return;
    this.openT += dt;
    if (this.hold) this.hold.textContent = `Holding ${a.holdDays.toFixed(1)} d · a day every ${HOLD_MS_PER_DAY / 1000} s`;
    if (this.ring) {
      const left = sim.autopilot ? Math.max(0, a.countdown / AUTOPILOT_MS) : 1;
      this.ring.style.strokeDasharray = `${left.toFixed(3)} 1`;
      this.ring.classList.toggle('idle', !sim.autopilot);
    }
    if (this.count) {
      const t = sim.autopilot ? `Autopilot takes ${a.aiKey} in ${Math.ceil(a.countdown / 1000)} s` : `Press ${a.options.map((o) => o.opt.key).join(', ').replace(/, (\w)$/, ' or $1')} · Enter takes ${a.aiKey}`;
      if (this.count.textContent !== t) this.count.textContent = t;
    }
  }
}
