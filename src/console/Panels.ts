/* Everything around the reticle: the six panels, the two side bars, the journey bar along
   the top, the copilot strip and the control strip. Values are read from the engine each frame. */
import { PACES, RATES, STAGES } from '../sim/data';
import { money, type LogLine, type Sim } from '../sim/engine';
import { CONFIG } from '../config';
import { arc, clamp, el, esc, svgRoot } from './svg';
import { BAR, DIAL_R, P, dialCentre, type Box } from './Frame';

export interface Actions {
  autopilot: () => void; pace: (i: number) => void; rate: () => void; inject: () => void;
  pause: () => void; reset: () => void; sound: () => void; full: () => void; help: () => void;
}

const SEGS = 30;
const JOURNEY = 48;

function box(host: HTMLElement, b: Box, cls: string, title: string) {
  const d = document.createElement('section');
  d.className = 'pnl ' + cls;
  Object.assign(d.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  d.innerHTML = `<h2>${title}</h2>`;
  host.appendChild(d);
  return d;
}

export class Panels {
  private q = <T extends Element = HTMLElement>(sel: string) => this.host.querySelector<T>(sel)!;
  private feedEl: HTMLElement;
  private barL: SVGRectElement[] = [];
  private barR: SVGRectElement[] = [];
  private journey: SVGRectElement[] = [];
  private paceArc: SVGPathElement;
  private paceGlow: SVGPathElement;
  private slackArc: SVGPathElement;
  private slackGlow: SVGPathElement;
  private slackNeedle: SVGLineElement;
  private shown = { conf: 0, marginPct: 0, pace: 0, slack: 0 };
  private cpMsg: HTMLElement;
  private cpState: HTMLElement;
  private cpNote: { text: string; t: number } | null = null;
  private cpIdleIdx = 0;
  private cpIdleT = 0;
  private cpKey = '';
  private lastLog: LogLine | null = null;

  constructor(private host: HTMLElement, private actions: Actions) {
    // corners
    const brand = document.createElement('div');
    brand.className = 'corner tl';
    brand.innerHTML = '<div class="brand">TradeCorp OS</div><div class="brand-sub">Order flight console · Advanced AI Lab</div>';
    host.appendChild(brand);
    const status = document.createElement('div');
    status.className = 'corner tr';
    status.innerHTML = '<div class="demo">Demo data</div><div class="phase" id="cnPhase"></div>';
    host.appendChild(status);
    const booth = document.createElement('div');
    booth.className = 'corner bl';
    booth.textContent = CONFIG.booth;
    host.appendChild(booth);
    const util = document.createElement('div');
    util.className = 'corner br';
    util.innerHTML = `<button type="button" data-a="reset">New order</button><button type="button" data-a="sound" id="cnSound">Sound</button><button type="button" data-a="full">Full screen</button><button type="button" data-a="help">Help</button>`;
    host.appendChild(util);

    // journey bar across the top: one segment per stretch of the order's life
    const jb = svgRoot(560, 30, 'journey');
    jb.style.left = '680px'; jb.style.top = '58px';
    for (let i = 0; i < JOURNEY; i++) this.journey.push(el('rect', { x: i * (560 / JOURNEY) + 1, y: 6, width: 560 / JOURNEY - 4, height: 18, class: 'js' }, jb));
    host.appendChild(jb);
    const jl = document.createElement('div');
    jl.className = 'journey-label';
    jl.innerHTML = '<span>Enquiry</span><span>Cash</span>';
    host.appendChild(jl);

    // side bars
    const bar = (b: typeof BAR.left, list: SVGRectElement[], cls: string, top: string, bottom: string) => {
      const s = svgRoot(b.w, b.h, 'sidebar ' + cls);
      s.style.left = b.x + 'px'; s.style.top = b.y + 'px';
      const h = b.h / SEGS;
      for (let i = 0; i < SEGS; i++) list.push(el('rect', { x: 2, y: b.h - (i + 1) * h + 2, width: b.w - 4, height: h - 4, class: 'sg' }, s));
      host.appendChild(s);
      const v = document.createElement('div');
      v.className = 'bar-val ' + cls;
      v.style.left = b.x - 24 + 'px'; v.style.top = b.y - 52 + 'px';
      v.innerHTML = `<b id="${top}"></b>`;
      host.appendChild(v);
      const l = document.createElement('div');
      l.className = 'bar-lbl ' + cls;
      l.style.left = b.x - 24 + 'px'; l.style.top = b.y + b.h + 44 + 'px';
      l.textContent = bottom;
      host.appendChild(l);
    };
    bar(BAR.left, this.barL, 'conf', 'cnConf', 'On time');
    bar(BAR.right, this.barR, 'margin', 'cnMarg', 'Margin');

    // panels
    box(host, P.order, 'order', 'Order').insertAdjacentHTML('beforeend', `
      <div class="ord-id" id="cnOrd">ORD-27-0418</div>
      <div class="ord-what" id="cnWhat"></div>
      <div class="kv"><span>Order value</span><b id="cnValue"></b></div>
      <div class="kv"><span>Buyer / factory price</span><b id="cnFob"></b></div>`);
    box(host, P.sched, 'sched', 'Schedule').insertAdjacentHTML('beforeend', `
      <div class="day"><span class="d-lbl">Day</span><b id="cnDay">0</b><span class="d-of" id="cnOf"></span></div>
      <div class="kv"><span>Cargo handover</span><b id="cnHand"></b></div>
      <div class="kv"><span>Cash in the bank</span><b id="cnCash"></b></div>`);
    this.feedEl = box(host, P.feed, 'feed', 'Live feed');
    this.feedEl.insertAdjacentHTML('beforeend', '<ol id="cnFeed"></ol>');
    box(host, P.status, 'status', 'Checkpoints').insertAdjacentHTML('beforeend', `
      <div class="st" id="stG1"><span>Gate 1 · factory cleared</span><b></b></div>
      <div class="st" id="stG2"><span>Gate 2 · shipment released</span><b></b></div>
      <div class="st" id="stRec"><span>Records written</span><b></b></div>
      <div class="st" id="stPar"><span>Partners reached</span><b></b></div>
      <div class="st" id="stLock"><span>Sales month</span><b></b></div>`);

    const pace = box(host, P.pace, 'pace', 'Production pace');
    pace.insertAdjacentHTML('beforeend', `<div class="dial-val" id="cnPace"><b></b><span>pieces a day</span></div>
      <div class="thrust" role="group" aria-label="Thrust">${PACES.map((p, i) => `<button type="button" data-pace="${i}" title="${p.label}">${p.id}</button>`).join('')}</div>`);
    const slack = box(host, P.slack, 'slack', 'Slack to ship date');
    slack.insertAdjacentHTML('beforeend', '<div class="dial-val" id="cnSlack"><b></b><span>days</span></div><div class="slack-say" id="cnSay"></div>');

    // dial arcs, drawn over the fixed faces
    const dial = (b: Box) => {
      const [cx, cy] = dialCentre(b);
      const s = svgRoot(2 * DIAL_R + 60, 2 * DIAL_R + 60, 'dial', `${-DIAL_R - 30} ${-DIAL_R - 30} ${2 * DIAL_R + 60} ${2 * DIAL_R + 60}`);
      s.style.left = cx - DIAL_R - 30 + 'px'; s.style.top = cy - DIAL_R - 30 + 'px';
      el('path', { d: arc(DIAL_R - 6, -120, 120), class: 'dl-base' }, s);
      const glow = el('path', { d: '', class: 'dl-glow' }, s);
      const lit = el('path', { d: '', class: 'dl-lit' }, s);
      host.appendChild(s);
      return { s, lit, glow };
    };
    const pd = dial(P.pace);
    this.paceArc = pd.lit; this.paceGlow = pd.glow;
    const sd = dial(P.slack);
    this.slackArc = sd.lit; this.slackGlow = sd.glow;
    // zero mark on the slack dial
    this.slackNeedle = el('line', { x1: 0, y1: -DIAL_R + 20, x2: 0, y2: -DIAL_R - 14, class: 'dl-zero' }, sd.s);

    // copilot strip
    const cp = document.createElement('div');
    cp.className = 'copilot';
    Object.assign(cp.style, { left: P.copilot.x + 'px', top: P.copilot.y + 'px', width: P.copilot.w + 'px', height: P.copilot.h + 'px' });
    cp.innerHTML = `<div class="cp-eye" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="cp-text"><div class="cp-state" id="cpState">AI copilot</div><div class="cp-msg" id="cpMsg"></div></div>`;
    host.appendChild(cp);
    this.cpMsg = cp.querySelector('#cpMsg')!;
    this.cpState = cp.querySelector('#cpState')!;

    // control strip
    const ctl = document.createElement('div');
    ctl.className = 'controls';
    Object.assign(ctl.style, { left: P.controls.x + 'px', top: P.controls.y + 'px', width: P.controls.w + 'px', height: P.controls.h + 'px' });
    ctl.innerHTML = `
      <button type="button" data-a="autopilot" id="cAp"><i></i>Autopilot</button>
      <button type="button" data-a="rate" id="cRate">Speed 1×</button>
      <button type="button" data-a="inject" id="cInj">Add a fault</button>
      <button type="button" data-a="pause" id="cPause">Pause</button>
      <div class="attract-note" id="cAttract">Demo flight · touch anywhere to fly your own order</div>`;
    host.appendChild(ctl);

    host.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => b.addEventListener('click', () => {
      (this.actions[b.dataset.a as keyof Actions] as () => void)();
      b.blur();
    }));
    host.querySelectorAll<HTMLButtonElement>('[data-pace]').forEach((b) => b.addEventListener('click', () => { this.actions.pace(+b.dataset.pace!); b.blur(); }));
  }

  reset() { this.lastLog = null; this.q('#cnFeed').innerHTML = ''; this.cpNote = null; this.cpKey = ''; }

  note(text: string, secs = 6) { this.cpNote = { text, t: secs }; this.cpKey = ''; }

  /* ------------------------------------------------------------ frame */
  frame(dt: number, sim: Sim, ctx: { attract: boolean; sound: boolean }) {
    const flying = sim.phase !== 'preflight';
    const k = Math.min(1, dt * 4);
    const set = (id: string, v: string) => { const e = this.q('#' + id); if (e.textContent !== v) e.textContent = v; };

    this.q('#cnPhase').textContent = !flying ? 'Standing by'
      : sim.phase === 'landed' ? 'Order closed'
        : `${sim.paused ? 'Paused' : sim.phase === 'decision' ? 'Fault open' : 'In flight'} · ${RATES[sim.rateIdx]}×${ctx.attract ? ' · demo' : ''}`;
    this.q('#cnSound').classList.toggle('on', ctx.sound);

    // journey bar
    const prog = sim.progress;
    const lit = Math.round(prog * JOURNEY);
    this.journey.forEach((r, i) => r.setAttribute('class', i < lit ? 'js on' : i === lit && flying && sim.phase !== 'landed' ? 'js head' : 'js'));

    if (!flying) {
      for (const r of [...this.barL, ...this.barR]) r.setAttribute('class', 'sg');
      set('cnConf', '–'); set('cnMarg', '–');
      this.cp(sim);
      this.controls(sim, ctx.attract);
      return;
    }

    // side bars
    this.shown.conf += (sim.confidence - this.shown.conf) * k;
    this.shown.marginPct += (sim.marginPct - this.shown.marginPct) * k;
    const cOn = Math.round((this.shown.conf / 100) * SEGS);
    const cCls = this.shown.conf < 50 ? 'sg on warn' : this.shown.conf < 75 ? 'sg on caut' : 'sg on';
    this.barL.forEach((r, i) => r.setAttribute('class', i < cOn ? cCls : 'sg'));
    const mOn = Math.round(clamp(this.shown.marginPct / 10, 0, 1) * SEGS);
    const mCls = this.shown.marginPct < 4 ? 'sg on warn' : this.shown.marginPct < 5.5 ? 'sg on caut' : 'sg on';
    this.barR.forEach((r, i) => r.setAttribute('class', i < mOn ? mCls : 'sg'));
    set('cnConf', `${Math.round(this.shown.conf)}%`);
    set('cnMarg', `${this.shown.marginPct.toFixed(1)}%`);

    // order
    const st = sim.setup;
    set('cnWhat', `${st.qty.toLocaleString('en-US')} ${st.product.label.toLowerCase()}s for ${st.market.label}`);
    set('cnValue', money(sim.value));
    set('cnFob', `$${st.product.fob.toFixed(2)} / $${sim.factFob.toFixed(2)}`);

    // schedule
    set('cnDay', String(Math.floor(sim.day)));
    set('cnOf', `of a ${st.window.days}-day window`);
    const ho = Math.round(sim.projectedHandover);
    set('cnHand', sim.handoverDay !== null ? `Day ${Math.round(sim.handoverDay)} · done` : `Day ${ho} projected`);
    set('cnCash', sim.cash ? `Day ${Math.round(sim.day)} · realised` : 'Pending');

    // checkpoints
    const stv = (id: string, v: string, cls: string) => {
      const row = this.q('#' + id);
      const b = row.querySelector('b')!;
      if (b.textContent !== v) b.textContent = v;
      row.className = 'st ' + cls;
    };
    for (const i of [0, 1] as const) {
      const g = sim.gates[i];
      const fault = sim.active?.def.gate === i;
      stv(i ? 'stG2' : 'stG1', g === 'clear' ? 'Cleared' : fault ? 'Refused' : g === 'hold' ? 'Checking' : 'Ahead', g === 'clear' ? 'ok' : fault ? 'warn' : g === 'hold' ? 'caut' : '');
    }
    stv('stRec', String(sim.records), sim.records ? 'ok' : '');
    stv('stPar', `${sim.partners.size} of 9`, sim.partners.size ? 'ok' : '');
    stv('stLock', sim.locked ? 'Locked' : 'Open', sim.locked ? 'ok' : '');

    // feed: newest at the top
    if (sim.log.length && sim.log[sim.log.length - 1] !== this.lastLog) {
      this.lastLog = sim.log[sim.log.length - 1];
      const lines = sim.log.slice(-6).reverse();
      this.q('#cnFeed').innerHTML = lines.map((l, i) => `<li class="${l.kind}${i === 0 ? ' new' : ''}"><span class="fd">D${Math.floor(l.day)}</span><span class="ft">${esc(l.text)}</span></li>`).join('');
    }

    // pace dial: eco to max spread across the arc
    const pcs = sim.pacePcsPerDay;
    this.shown.pace += (pcs - this.shown.pace) * k;
    const base = st.qty / (40 * sim.scale);
    const frac = clamp(0.5 + (this.shown.pace / base - 1) * 2.2, 0.04, 1);
    const pa = arc(DIAL_R - 6, -120, -120 + frac * 240);
    this.paceArc.setAttribute('d', pa); this.paceGlow.setAttribute('d', pa);
    this.paceArc.setAttribute('class', `dl-lit${sim.pace === 2 ? ' caut' : ''}`);
    set('cnPace', '');
    const pv = this.q('#cnPace');
    pv.innerHTML = `<b>${Math.round(this.shown.pace).toLocaleString('en-US')}</b><span>pieces a day</span>`;
    this.host.querySelectorAll<HTMLButtonElement>('[data-pace]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.pace! === sim.pace)));

    // slack dial: -15 to +25 days, zero marked
    const slack = sim.slack;
    this.shown.slack += (slack - this.shown.slack) * k;
    const z = -120 + (15 / 40) * 240;
    const sa = -120 + clamp((this.shown.slack + 15) / 40, 0, 1) * 240;
    const sp = sa >= z ? arc(DIAL_R - 6, z, Math.max(z + 0.5, sa)) : arc(DIAL_R - 6, sa, z);
    this.slackArc.setAttribute('d', sp); this.slackGlow.setAttribute('d', sp);
    this.slackNeedle.setAttribute('transform', `rotate(${z})`);
    const sCls = this.shown.slack < 0 ? ' warn' : this.shown.slack < 3 ? ' caut' : '';
    this.slackArc.setAttribute('class', 'dl-lit' + sCls);
    const sv = Math.round(this.shown.slack);
    this.q('#cnSlack').innerHTML = `<b class="${sCls.trim()}">${sv > 0 ? '+' : ''}${sv}</b><span>days</span>`;
    set('cnSay', sim.handoverDay !== null ? (slack >= 0 ? 'Handed over on time' : `Handed over ${-Math.round(slack)} days late`)
      : slack >= 3 ? 'Ship date holds' : slack >= 0 ? 'Ship date is tight' : `Ship date missed by ${-Math.round(slack)} days`);
    this.q('#cnSay').className = 'slack-say' + sCls;

    this.cp(sim, dt);
    this.controls(sim, ctx.attract);
  }

  private controls(sim: Sim, attract: boolean) {
    const flying = sim.phase === 'flight' || sim.phase === 'decision' || sim.phase === 'rollout';
    this.q('#cAp').classList.toggle('on', sim.autopilot);
    this.q('#cAp').toggleAttribute('disabled', !flying);
    this.q('#cRate').textContent = `Speed ${RATES[sim.rateIdx]}×`;
    this.q('#cRate').toggleAttribute('disabled', !flying);
    this.q('#cInj').toggleAttribute('disabled', sim.phase !== 'flight');
    this.q('#cPause').textContent = sim.paused ? 'Resume' : 'Pause';
    this.q('#cPause').classList.toggle('on', sim.paused);
    this.q('#cPause').toggleAttribute('disabled', !flying);
    this.host.classList.toggle('attract', attract);
  }

  /* the copilot's running commentary */
  private cp(sim: Sim, dt = 0) {
    let state = 'AI copilot · monitoring';
    let msg = '';
    let mode = 'watch';
    if (sim.phase === 'preflight') { state = 'AI copilot · standing by'; msg = 'Set the order, then take off. I will watch every step.'; mode = 'idle'; }
    else if (sim.phase === 'landed' || sim.phase === 'rollout') { state = 'AI copilot · order closed'; msg = `Cash realised. Margin ${money(sim.margin)}, ${sim.marginPct.toFixed(1)}% of the order.`; mode = 'done'; }
    else if (sim.phase === 'decision' && sim.active) {
      const a = sim.active;
      const best = a.options.find((o) => o.opt.key === a.aiKey)!;
      mode = 'fault';
      state = `AI copilot · recommends ${a.aiKey}`;
      msg = sim.autopilot ? `${best.opt.label}. Autopilot takes it in ${Math.ceil(a.countdown / 1000)} s.` : `${best.opt.label}. Your call: A, B${a.options.length > 2 ? ' or C' : ''}.`;
    } else if (this.cpNote) {
      this.cpNote.t -= dt;
      mode = 'note';
      state = 'AI copilot · decision logged';
      msg = this.cpNote.text;
      if (this.cpNote.t <= 0) this.cpNote = null;
    } else {
      this.cpIdleT += dt;
      if (this.cpIdleT > 5) { this.cpIdleT = 0; this.cpIdleIdx++; }
      const st = STAGES[sim.stage];
      const slack = Math.round(sim.slack);
      const lines = [
        `${st.id} ${st.name}. ${slack >= 0 ? `Slack ${slack} days, the ship date holds.` : `${-slack} days behind the ship date.`}`,
        `Margin ${money(sim.margin)}, ${sim.marginPct.toFixed(1)}%. ${sim.pace === 2 ? 'Max pace is costing overtime.' : sim.pace === 0 ? 'Eco pace is saving cost.' : 'Cruise pace, no overtime.'}`,
        `${sim.records} records written, ${sim.partners.size} of 9 partners reached. No two copies of any record.`,
      ];
      msg = lines[this.cpIdleIdx % lines.length];
      mode = 'watch';
    }
    // the message types itself in when its meaning changes; a ticking countdown just updates
    const key = mode + state + (mode === 'fault' ? '' : msg);
    if (this.cpState.textContent !== state) this.cpState.textContent = state;
    if (this.cpMsg.textContent !== msg) this.cpMsg.textContent = msg;
    if (key !== this.cpKey) {
      this.cpKey = key;
      this.cpMsg.closest('.copilot')!.className = 'copilot ' + mode;
      this.cpMsg.classList.remove('type');
      void this.cpMsg.offsetWidth;
      this.cpMsg.classList.add('type');
    }
  }
}
