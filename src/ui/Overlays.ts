/* Flight plan (before takeoff), debrief (after landing) and the controls card. */
import { FAULT_BY_ID, FAULT_PLANS, MARGIN_RATE, MARKETS, PRODUCTS, QTYS, WINDOWS, type FaultPlan, type Market, type Product, type ShipWindow } from '../sim/data';
import { money, type Sim } from '../sim/engine';
import { CONFIG } from '../config';

export interface PlanChoice { market: Market; product: Product; qty: number; window: ShipWindow; plan: FaultPlan; autopilot: boolean }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Overlays {
  choice: PlanChoice = { market: MARKETS[0], product: PRODUCTS[0], qty: QTYS[1], window: WINDOWS[1], plan: FAULT_PLANS[0], autopilot: false };
  onTakeoff: () => void = () => {};
  onAgain: (sameOrder: boolean) => void = () => {};
  constructor(private host: HTMLElement, private help: HTMLElement) {
    this.help.innerHTML = `<div class="sheet"><h2>Console controls</h2><dl>
      <dt><kbd>Space</kbd> / <kbd>Enter</kbd></dt><dd>Take off from the order form</dd>
      <dt><kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd></dt><dd>Choose a way through a fault</dd>
      <dt><kbd>Enter</kbd></dt><dd>Take the copilot pick</dd>
      <dt><kbd>P</kbd></dt><dd>Autopilot on or off: it takes the copilot pick after 7 s</dd>
      <dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Production pace: eco, cruise, max. Max saves days, costs overtime, raises defects</dd>
      <dt><kbd>T</kbd></dt><dd>Speed 1×, 2×, 4×</dd>
      <dt><kbd>X</kbd></dt><dd>Put a fault on the route ahead</dd>
            <dt><kbd>Space</kbd></dt><dd>Pause or resume the flight</dd>
      <dt><kbd>R</kbd> <kbd>F</kbd> <kbd>M</kbd></dt><dd>New order · full screen · sound</dd>
      <dt><kbd>H</kbd> / <kbd>Esc</kbd></dt><dd>Show or hide this card</dd>
    </dl></div>`;
  }

  hide() { this.host.hidden = true; this.host.innerHTML = ''; }
  get open() { return !this.host.hidden; }

  /* ---------------------------------------------------------------- flight plan */
  showPlan() {
    const c = this.choice;
    const row = (k: string, name: string, items: { label: string; on: boolean }[]) =>
      `<span class="k">${k}</span><div class="chips">${items.map((it, i) => `<button class="chip" type="button" data-row="${name}" data-i="${i}" aria-pressed="${it.on}">${esc(it.label)}</button>`).join('')}</div>`;
    this.host.innerHTML = `<div class="sheet">
      <h1>Fly one order from enquiry to cash</h1>
      <p class="sub">Set the order the way a buyer gives it to you. The order flies through six processes, two compliance gates and nine partners. Your AI copilot watches every step and brings you the options when something goes wrong.</p>
      <div class="fms">
        ${row('Buyer market', 'market', MARKETS.map((m) => ({ label: m.label, on: m.id === c.market.id })))}
        ${row('Product', 'product', PRODUCTS.map((p) => ({ label: `${p.label} · $${p.fob.toFixed(2)}`, on: p.id === c.product.id })))}
        ${row('Quantity', 'qty', QTYS.map((q) => ({ label: q.toLocaleString('en-US') + ' pcs', on: q === c.qty })))}
        ${row('Ship window', 'window', WINDOWS.map((w) => ({ label: `${w.days} days`, on: w.days === c.window.days })))}
        ${row('Faults', 'plan', FAULT_PLANS.map((p) => ({ label: p.label, on: p.id === c.plan.id })))}
        ${row('Decisions', 'ap', [{ label: 'I decide, copilot advises', on: !c.autopilot }, { label: 'Autopilot takes the copilot pick', on: c.autopilot }])}
      </div>
      <div class="go">
        <button class="launch" type="button" id="goBtn">Take off</button>
        <div class="val">Order value <b id="pVal"></b><br><span id="pMargin"></span></div>
        <div class="keys"><kbd>Space</kbd> take off · <kbd>H</kbd> controls<br>Demo data · ${esc(CONFIG.booth)}</div>
      </div></div>`;
    this.host.hidden = false;
    this.syncPlan();
    this.host.querySelectorAll<HTMLButtonElement>('[data-row]').forEach((b) => b.addEventListener('click', () => {
      const i = +b.dataset.i!;
      switch (b.dataset.row) {
        case 'market': c.market = MARKETS[i]; break;
        case 'product': c.product = PRODUCTS[i]; break;
        case 'qty': c.qty = QTYS[i]; break;
        case 'window': c.window = WINDOWS[i]; break;
        case 'plan': c.plan = FAULT_PLANS[i]; break;
        case 'ap': c.autopilot = i === 1; break;
      }
      this.syncPlan();
    }));
    this.host.querySelector<HTMLButtonElement>('#goBtn')!.addEventListener('click', () => this.onTakeoff());
  }

  private syncPlan() {
    const c = this.choice;
    this.host.querySelectorAll<HTMLButtonElement>('[data-row]').forEach((b) => {
      const i = +b.dataset.i!;
      const on = (b.dataset.row === 'market' && MARKETS[i].id === c.market.id)
        || (b.dataset.row === 'product' && PRODUCTS[i].id === c.product.id)
        || (b.dataset.row === 'qty' && QTYS[i] === c.qty)
        || (b.dataset.row === 'window' && WINDOWS[i].days === c.window.days)
        || (b.dataset.row === 'plan' && FAULT_PLANS[i].id === c.plan.id)
        || (b.dataset.row === 'ap' && (i === 1) === c.autopilot);
      b.setAttribute('aria-pressed', String(on));
    });
    const v = c.qty * c.product.fob;
    const fact = Math.round((c.product.fob - c.product.fob * MARGIN_RATE) * 100) / 100;
    const el = this.host.querySelector('#pVal');
    if (el) el.textContent = money(v);
    const m = this.host.querySelector('#pMargin');
    if (m) m.textContent = `Factory $${fact.toFixed(2)} · target margin ${money(c.qty * (c.product.fob - fact))}`;
  }

  /* ---------------------------------------------------------------- debrief */
  showDebrief(sim: Sim, attract: boolean) {
    const s = sim.summary();
    const by = Math.round(s.onTimeBy);
    const verdict = by >= 0 ? (by >= 3 ? `Landed. Handed over ${by} days early.` : by > 0 ? `Landed. On time with ${by} day${by === 1 ? '' : 's'} to spare.` : 'Landed. On time, to the day.') : `Landed. Handed over ${-by} day${by === -1 ? '' : 's'} late.`;
    const calls = s.decisions.map((d) => {
      const f = FAULT_BY_ID[d.faultId];
      const o = f.options.find((x) => x.key === d.key)!;
      return `<tr><td class="code">${esc(d.code)}</td><td>${d.by === 'autopilot' ? 'Autopilot' : 'You'}: ${d.key} · ${esc(o.label)}</td><td class="${d.key === d.aiKey ? 'agree' : 'differ'}">${d.key === d.aiKey ? 'Copilot agreed' : 'Copilot: ' + d.aiKey}</td><td>${(d.ms / 1000 / sim.rate).toFixed(1)} s</td></tr>`;
    }).join('');
    const rows = [
      ['Buyer invoice', money(s.value)],
      ['Factory invoice', '− ' + money(s.value - s.baseMargin)],
      ['Pace: overtime or savings', s.paceCost ? (s.paceCost > 0 ? '− ' : '+ ') + money(Math.abs(s.paceCost)) : '$0'],
      ['Your decisions', s.decisionCost ? '− ' + money(s.decisionCost) : '$0'],
      ['Risks that bit later', s.penaltyCost > 0.5 ? '− ' + money(s.penaltyCost) : '$0'],
    ];
    this.host.innerHTML = `<div class="sheet"><div class="debrief">
      <div>
        <h1 class="${by < 0 ? 'late' : ''}">${verdict}</h1>
        <p class="sub" style="margin-bottom:0">Cargo handed over on day ${Math.round(s.handover)} of a ${sim.setup.window.days}-day window. Cash in the bank on day ${Math.round(s.cashDay)}. ${s.decisions.length ? `${s.decisions.length} fault${s.decisions.length === 1 ? '' : 's'} on the route, ${s.agreed} decided the copilot's way.` : 'A clean flight, no faults on the route.'}</p>
        <div class="stats">
          <div class="stat"><div class="k">Margin</div><div class="v">${s.marginPct.toFixed(1)}<small>%</small></div></div>
          <div class="stat"><div class="k">Records</div><div class="v">${s.records}</div></div>
          <div class="stat"><div class="k">Partners</div><div class="v">${s.partners}<small>/9</small></div></div>
          <div class="stat"><div class="k">Holding</div><div class="v">${s.holdDays.toFixed(1)}<small> d</small></div></div>
        </div>
        ${calls ? `<table class="calls"><tr><th>Fault</th><th>Call</th><th>Copilot</th><th>Time</th></tr>${calls}</table>` : ''}
        <div class="go">
          <button class="launch" type="button" id="againBtn">Fly another order</button>
          <button class="ghost" type="button" id="sameBtn">Same order, new faults</button>
          ${attract ? '<div class="keys">Demo flight<br>touch to fly your own</div>' : ''}
        </div>
      </div>
      <div class="ledger"><h2>Order ledger · demo data</h2><table>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}
        <tr class="total"><td>Margin</td><td>${money(s.margin)}</td></tr></table>
        <p class="note">Margin is buyer invoice minus factory invoice minus what the flight cost. It is calculated from the records, never typed in.</p>
        <p class="booth">${esc(CONFIG.cta)}<br>${esc(CONFIG.booth)}</p>
      </div></div></div>`;
    this.host.hidden = false;
    this.host.querySelector('#againBtn')!.addEventListener('click', () => this.onAgain(false));
    this.host.querySelector('#sameBtn')!.addEventListener('click', () => this.onAgain(true));
  }

  toggleHelp(force?: boolean) { this.help.hidden = force === undefined ? !this.help.hidden : !force; }
  get helpOpen() { return !this.help.hidden; }
}
