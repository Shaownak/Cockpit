/* The centre of the console: the order's journey as a ring.
   Six arcs are the six processes, the marker is the order, the two notches are the
   compliance gates, the outer hexagons are the nine partners and the three inner nodes
   are the processes that run alongside (rules, compliance, platform). */
import { PARTNERS, RAILS, STAGES, type FaultDef, type FlowKind, type PartnerId, type RailId, type Resolve, type Severity } from '../sim/data';
import type { Sim } from '../sim/engine';
import { arc, clamp, el, hex, pol, svgRoot } from './svg';
import { CX, CY } from './Frame';

const R = 420;               // half the reticle box
const R_RING = 258, R_PART = 372, R_RAIL = 150, R_IN = 112, R_LABEL = 284;
const SPAN = 60, GAP = 3, LEN = SPAN - 2 * GAP, START = -30;
/* 2.0 sits at twelve o'clock and the order travels clockwise to 7.0 at eleven */
export const angleOf = (i: number, t: number) => START + i * SPAN + GAP + clamp(t, 0, 1) * LEN;

const PART_ANGLE: Record<PartnerId, number> = { buyer: -8, supp: 28, lab: 64, cert: 100, fact: 136, team: 180, log: 222, cust: 262, bank: 300 };
const RAIL_ANGLE: Record<RailId, number> = { '8.0': 0, '9.0': 120, '1.0': 240 };
const GATE_ANGLE = [angleOf(2, 0.22), angleOf(4, 0.08)];
const STAGE_WORD = ['Style', 'Sample', 'Order', 'Production', 'Shipment', 'Cash'];

interface Node { g: SVGGElement; label: SVGGElement; flare: number; pos: [number, number] }
interface Flow {
  g: SVGGElement; path: SVGPathElement; heads: Record<FlowKind, SVGElement>;
  on: boolean; t: number; dur: number; kind: FlowKind;
  src: () => [number, number]; dst: () => [number, number]; onArrive: () => void; fade: number;
}
interface Burst { c: SVGCircleElement; on: boolean; t: number; dur: number; x: number; y: number; r0: number; r1: number }

export class Reticle {
  readonly root: HTMLDivElement;
  private main: SVGSVGElement;
  private arcs: { base: SVGPathElement; lit: SVGPathElement; glow: SVGPathElement; label: SVGTextElement }[] = [];
  private nodes = new Map<string, Node>();
  private gates: { g: SVGGElement; state: 'idle' | 'hold' | 'clear' }[] = [];
  private marker: SVGGElement;
  private trail: SVGPathElement[] = [];
  private inner: SVGPathElement;
  private lock: SVGGElement;
  private lockT = 0;
  private lockOn = false;
  private storm: SVGPolylineElement;
  private stormGlow: SVGPolylineElement;
  private stormOn = false;
  private stormA = 0;
  private stormFade = 0;
  private stormTick = 0;
  private flows: Flow[] = [];
  private bursts: Burst[] = [];
  private angle = angleOf(0, 0);
  private markerXY: [number, number] = pol(R_RING, angleOf(0, 0));
  private cId: HTMLElement;
  private cName: HTMLElement;
  private cSub: HTMLElement;
  private cCall: HTMLElement;
  private callT = 0;
  private lastStage = -1;
  private time = 0;

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    root.id = 'reticle';
    root.style.left = CX - R + 'px';
    root.style.top = CY - R + 'px';
    host.appendChild(root);
    this.root = root;
    const vb = `${-R} ${-R} ${2 * R} ${2 * R}`;

    // three rotating layers, each its own element so the browser can turn it without repainting
    const ticks = svgRoot(2 * R, 2 * R, 'r-layer r-ticks', vb);
    for (let i = 0; i < 120; i++) {
      const a = i * 3;
      const long = i % 10 === 0;
      const [x0, y0] = pol(318, a);
      const [x1, y1] = pol(long ? 336 : 326, a);
      el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: long ? 'tk long' : 'tk' }, ticks);
    }
    el('path', { d: arc(342, 200, 250), class: 'tk-arc' }, ticks);
    el('path', { d: arc(342, 20, 70), class: 'tk-arc' }, ticks);
    root.appendChild(ticks);

    const dash = svgRoot(2 * R, 2 * R, 'r-layer r-dash', vb);
    el('circle', { r: 204, class: 'ds' }, dash);
    for (const a of [0, 90, 180, 270]) el('path', { d: arc(214, a - 12, a + 12), class: 'ds-arc' }, dash);
    root.appendChild(dash);

    const sweep = svgRoot(2 * R, 2 * R, 'r-layer r-sweep', vb);
    const sd = el('defs', {}, sweep);
    const sg = el('linearGradient', { id: 'sweepg', x1: '0', y1: '0', x2: '1', y2: '0' }, sd);
    el('stop', { offset: '0', 'stop-color': '#22c8ff', 'stop-opacity': '0' }, sg);
    el('stop', { offset: '1', 'stop-color': '#22c8ff', 'stop-opacity': '.16' }, sg);
    const [sx, sy] = pol(198, 0);
    const [ex, ey] = pol(198, 42);
    el('path', { d: `M0 0L${ex} ${ey}A198 198 0 0 0 ${sx} ${sy}Z`, fill: 'url(#sweepg)' }, sweep);
    el('line', { x1: 0, y1: 0, x2: ex, y2: ey, class: 'sw-line' }, sweep);
    root.appendChild(sweep);

    // the live layer
    const s = svgRoot(2 * R, 2 * R, 'r-layer r-main', vb);
    root.appendChild(s);
    this.main = s;
    el('circle', { r: R_PART, class: 'orbit' }, s);
    el('circle', { r: R_RING + 16, class: 'ring-edge' }, s);
    el('circle', { r: R_RING - 16, class: 'ring-edge' }, s);
    el('circle', { r: R_IN, class: 'in-base' }, s);
    this.inner = el('path', { d: '', class: 'in-lit' }, s);

    // crosshair
    for (const a of [0, 90, 180, 270]) {
      const [x0, y0] = pol(R_IN + 8, a);
      const [x1, y1] = pol(R_IN + 30, a);
      el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'xh' }, s);
    }

    // process arcs
    STAGES.forEach((st, i) => {
      const a0 = angleOf(i, 0), a1 = angleOf(i, 1);
      const base = el('path', { d: arc(R_RING, a0, a1), class: 'pa-base' }, s);
      const glow = el('path', { d: '', class: 'pa-glow' }, s);
      const lit = el('path', { d: '', class: 'pa-lit' }, s);
      // labels curve along the outside of the ring; on the lower half the path runs backwards so text stays upright
      const mid = (a0 + a1) / 2;
      const lower = mid > 90 && mid < 270;
      let d: string;
      if (lower) {
        const [x1, y1] = pol(R_LABEL + 12, a1);
        const [x0, y0] = pol(R_LABEL + 12, a0);
        d = `M${x1.toFixed(1)} ${y1.toFixed(1)}A${R_LABEL + 12} ${R_LABEL + 12} 0 0 0 ${x0.toFixed(1)} ${y0.toFixed(1)}`;
      } else d = arc(R_LABEL, a0, a1);
      el('path', { id: 'plbl' + i, d, fill: 'none' }, s);
      const label = el('text', { class: 'pa-label' }, s);
      label.innerHTML = `<textPath href="#plbl${i}" startOffset="50%" text-anchor="middle"><tspan class="pid">${st.id}</tspan> ${STAGE_WORD[i]}</textPath>`;
      this.arcs.push({ base, lit, glow, label });
    });

    // gate notches
    GATE_ANGLE.forEach((a, i) => {
      const g = el('g', { class: 'gate idle' }, s);
      const [x0, y0] = pol(R_RING - 26, a);
      const [x1, y1] = pol(R_RING + 26, a);
      el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'gt-bar' }, g);
      const [bx, by] = pol(R_RING - 44, a);
      const t = el('text', { x: bx, y: by + 5, 'text-anchor': 'middle', class: 'gt-text' }, g);
      t.textContent = `G${i + 1}`;
      this.gates.push({ g, state: 'idle' });
    });

    // rails inside the ring
    for (const r of RAILS) {
      const pos = pol(R_RAIL, RAIL_ANGLE[r.id]);
      const g = el('g', { class: 'node rail', transform: `translate(${pos[0]} ${pos[1]})` }, s);
      el('circle', { r: 21, class: 'nd-shape' }, g);
      const t = el('text', { y: 5, 'text-anchor': 'middle', class: 'nd-code' }, g);
      t.textContent = r.id;
      const label = this.nodeLabel(r.name, [pos[0], pos[1] + (RAIL_ANGLE[r.id] === 0 ? -38 : 40)]);
      this.nodes.set(r.id, { g, label, flare: 0, pos });
    }

    // partners on the orbit
    for (const p of PARTNERS) {
      const pos = pol(R_PART, PART_ANGLE[p.id]);
      const g = el('g', { class: 'node partner', transform: `translate(${pos[0]} ${pos[1]})` }, s);
      el('polygon', { points: hex(27), class: 'nd-shape' }, g);
      el('polygon', { points: hex(33), class: 'nd-halo' }, g);
      const t = el('text', { y: 5, 'text-anchor': 'middle', class: 'nd-code' }, g);
      t.textContent = p.code;
      const lp = pol(R_PART - 62, PART_ANGLE[p.id]);
      const label = this.nodeLabel(p.name, lp);
      this.nodes.set(p.id, { g, label, flare: 0, pos });
    }

    // flows
    for (let i = 0; i < 8; i++) {
      const g = el('g', { class: 'flow', opacity: 0 }, s);
      const path = el('path', { d: '', class: 'fl-path', pathLength: 1 }, g);
      const heads = {
        data: el('circle', { r: 6, class: 'fh data' }, g),
        goods: el('rect', { x: -6, y: -6, width: 12, height: 12, class: 'fh goods' }, g),
        money: el('polygon', { points: '0,-9 7,0 0,9 -7,0', class: 'fh money' }, g),
        control: el('polygon', { points: '0,-8 8,6 -8,6', class: 'fh control' }, g),
      } as Record<FlowKind, SVGElement>;
      this.flows.push({ g, path, heads, on: false, t: 0, dur: 1, kind: 'data', src: () => [0, 0], dst: () => [0, 0], onArrive: () => {}, fade: 0 });
    }

    // the order marker with its comet trail
    for (let i = 0; i < 4; i++) this.trail.push(el('path', { d: '', class: 'trail', opacity: 0.55 - i * 0.13 }, s));
    this.storm = el('polyline', { points: '', class: 'storm' }, s);
    this.stormGlow = el('polyline', { points: '', class: 'storm-glow' }, s);
    this.marker = el('g', { class: 'marker' }, s);
    el('circle', { r: 26, class: 'mk-halo' }, this.marker);
    el('circle', { r: 17, class: 'mk-ring' }, this.marker);
    el('polygon', { points: '0,-11 9,0 0,11 -9,0', class: 'mk-core' }, this.marker);

    // target lock brackets, shown while a fault is open
    this.lock = el('g', { class: 'lock', opacity: 0 }, s);
    for (let i = 0; i < 4; i++) {
      const g = el('g', { transform: `rotate(${i * 90})` }, this.lock);
      el('path', { d: 'M-40 -24V-40H-24', class: 'lk' }, g);
    }

    for (let i = 0; i < 6; i++) {
      const c = el('circle', { r: 0, class: 'burst', opacity: 0 }, s);
      this.bursts.push({ c, on: false, t: 0, dur: 1, x: 0, y: 0, r0: 0, r1: 0 });
    }

    // centre readout
    const c = document.createElement('div');
    c.className = 'r-centre';
    c.innerHTML = '<div class="rc-id"></div><div class="rc-name"></div><div class="rc-sub"></div><div class="rc-call"></div>';
    root.appendChild(c);
    this.cId = c.querySelector('.rc-id')!;
    this.cName = c.querySelector('.rc-name')!;
    this.cSub = c.querySelector('.rc-sub')!;
    this.cCall = c.querySelector('.rc-call')!;
  }

  private nodeLabel(text: string, [x, y]: [number, number]) {
    const g = el('g', { class: 'nd-label', transform: `translate(${x} ${y})`, opacity: 0 }, this.main);
    const w = text.length * 9.6 + 22;
    el('rect', { x: -w / 2, y: -15, width: w, height: 28, rx: 3 }, g);
    const t = el('text', { y: 5, 'text-anchor': 'middle' }, g);
    t.textContent = text;
    return g;
  }

  /* ------------------------------------------------------------ events */
  reset() {
    this.gates.forEach((_, i) => this.setGate(i as 0 | 1, 'idle'));
    this.lockOn = false; this.lockT = 0; this.lock.setAttribute('opacity', '0');
    this.stormOn = false; this.stormFade = 0;
    this.storm.setAttribute('points', ''); this.stormGlow.setAttribute('points', '');
    for (const f of this.flows) { f.on = false; f.fade = 0; f.g.setAttribute('opacity', '0'); }
    for (const n of this.nodes.values()) { n.flare = 0; n.g.classList.remove('seen'); }
    this.angle = angleOf(0, 0);
    this.callT = 0;
    this.lastStage = -1;
    this.root.classList.remove('alert-caution', 'alert-warning', 'alert-advisory', 'complete');
  }

  exchange(kind: FlowKind, from?: PartnerId, to?: PartnerId, rail?: RailId, big = false) {
    const node = this.nodes.get((from ?? to ?? rail)!);
    if (!node) return;
    const f = this.flows.find((x) => !x.on && x.fade <= 0) ?? this.flows.find((x) => !x.on) ?? this.flows[0];
    const mk = () => this.markerXY;
    const np = () => node.pos;
    const outbound = !!to;
    f.on = true; f.t = 0; f.fade = 0; f.kind = kind;
    f.dur = big ? 1.6 : 1.05;
    f.src = outbound ? mk : np;
    f.dst = outbound ? np : mk;
    node.flare = Math.max(node.flare, outbound ? 0.4 : 1);
    node.g.classList.add('seen');
    f.onArrive = () => {
      if (outbound) node.flare = 1;
      const [x, y] = f.dst();
      this.burst(x, y, outbound ? 30 : 12, outbound ? 52 : 44, 0.6);
      if (big) this.burst(x, y, 20, 120, 1.2);
    };
    for (const k in f.heads) (f.heads[k as FlowKind] as SVGElement).style.display = k === kind ? '' : 'none';
    f.g.classList.toggle('big', big);
  }

  setGate(id: 0 | 1, state: 'idle' | 'hold' | 'clear') {
    const g = this.gates[id];
    if (g.state === state && state !== 'idle') return;
    g.state = state;
    g.g.setAttribute('class', `gate ${state}`);
    if (state === 'clear') { const [x, y] = pol(R_RING, GATE_ANGLE[id]); this.burst(x, y, 16, 90, 1); }
  }

  fault(def: FaultDef) {
    this.lockOn = true; this.lockT = 0;
    this.stormOn = true; this.stormFade = 1;
    this.stormA = this.angle + 4;
    this.setSeverity(def.severity);
    const n = this.nodes.get(def.partner);
    if (n) { n.flare = 1.4; n.g.classList.add('seen', 'alarm'); }
    if (def.rail) this.nodes.get(def.rail)?.g.classList.add('alarm');
  }

  resolved(resolve: Resolve) {
    this.lockOn = false;
    this.stormOn = false;
    this.root.classList.remove('alert-caution', 'alert-warning', 'alert-advisory');
    for (const n of this.nodes.values()) n.g.classList.remove('alarm');
    const [x, y] = this.markerXY;
    this.burst(x, y, 20, resolve === 'through' ? 70 : 110, 1);
  }

  private setSeverity(sev: Severity) {
    this.root.classList.remove('alert-caution', 'alert-warning', 'alert-advisory');
    this.root.classList.add('alert-' + sev);
  }

  /* a ring that spreads from a point, or from the centre when x, y are 0 */
  burst(x: number, y: number, r0: number, r1: number, dur: number) {
    const b = this.bursts.find((q) => !q.on) ?? this.bursts[0];
    Object.assign(b, { on: true, t: 0, dur, x, y, r0, r1 });
    b.c.setAttribute('cx', String(x)); b.c.setAttribute('cy', String(y));
  }

  ringFlash() { this.burst(0, 0, R_RING - 10, R_RING + 90, 1.4); this.burst(0, 0, R_IN, R_RING - 20, 1.1); }

  callout(text: string, tone: 'info' | 'good' | 'alert' = 'info', secs = 2.4) {
    this.cCall.textContent = text;
    this.cCall.className = 'rc-call on ' + tone;
    this.callT = secs;
    this.root.classList.add('calling');
  }

  /* ------------------------------------------------------------ frame */
  frame(dt: number, sim: Sim) {
    this.time += dt;
    const flying = sim.phase !== 'preflight';
    const done = sim.phase === 'rollout' || sim.phase === 'landed';
    const target = !flying ? angleOf(0, 0) : done ? START + 360 - GAP : angleOf(sim.stage, sim.t);
    this.angle += (target - this.angle) * Math.min(1, dt * 6);
    const a = this.angle;
    this.markerXY = pol(R_RING, a);
    const [mx, my] = this.markerXY;
    this.marker.setAttribute('transform', `translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${a.toFixed(1)})`);
    this.marker.classList.toggle('parked', !flying);
    for (let i = 0; i < this.trail.length; i++) {
      const t1 = a - i * 6, t0 = Math.max(START + GAP, a - (i + 1) * 6);
      this.trail[i].setAttribute('d', flying && t1 > t0 + 0.5 ? arc(R_RING, t0, t1) : '');
    }

    // process arcs
    this.arcs.forEach((p, i) => {
      const a0 = angleOf(i, 0), a1 = angleOf(i, 1);
      const state = !flying ? 'pending' : done || sim.stageState[i] === 'done' ? 'done' : sim.stageState[i];
      const end = state === 'done' ? a1 : state === 'active' ? Math.min(a1, Math.max(a0, a)) : a0;
      const d = end > a0 + 0.2 ? arc(R_RING, a0, end) : '';
      p.lit.setAttribute('d', d);
      p.glow.setAttribute('d', d);
      p.base.setAttribute('class', `pa-base ${state}`);
      p.label.setAttribute('class', `pa-label ${state}`);
    });

    // inner ring: progress through the current process
    const tt = !flying ? 0 : done ? 1 : sim.t;
    this.inner.setAttribute('d', tt > 0.003 ? arc(R_IN, 0, tt * 360) : '');

    // nodes cool down after an exchange
    for (const n of this.nodes.values()) {
      if (n.flare > 0) n.flare = Math.max(0, n.flare - dt * 0.55);
      const f = Math.min(1, n.flare);
      n.g.style.setProperty('--fl', f.toFixed(3));
      n.g.classList.toggle('hot', f > 0.05);
      n.label.setAttribute('opacity', (n.g.classList.contains('alarm') ? 1 : Math.min(1, f * 2.2)).toFixed(2));
    }

    // flows
    for (const f of this.flows) {
      if (!f.on && f.fade <= 0) continue;
      const [x0, y0] = f.src();
      const [x1, y1] = f.dst();
      const cx = (x0 + x1) * 0.36, cy = (y0 + y1) * 0.36;
      f.path.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`);
      if (f.on) {
        f.t += dt / f.dur;
        const p = Math.min(1, f.t);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const u = 1 - e;
        const hx = u * u * x0 + 2 * u * e * cx + e * e * x1;
        const hy = u * u * y0 + 2 * u * e * cy + e * e * y1;
        f.heads[f.kind].setAttribute('transform', `translate(${hx.toFixed(1)} ${hy.toFixed(1)})`);
        f.path.style.strokeDasharray = `${e.toFixed(3)} 1`;
        f.g.setAttribute('opacity', '1');
        if (p >= 1) { f.on = false; f.fade = 1; f.onArrive(); f.heads[f.kind].style.display = 'none'; }
      } else {
        f.fade -= dt * 1.4;
        f.path.style.strokeDasharray = '1 0';
        f.g.setAttribute('opacity', Math.max(0, f.fade * 0.8).toFixed(2));
      }
    }

    // bursts
    for (const b of this.bursts) {
      if (!b.on) continue;
      b.t += dt / b.dur;
      if (b.t >= 1) { b.on = false; b.c.setAttribute('opacity', '0'); continue; }
      const e = 1 - Math.pow(1 - b.t, 3);
      b.c.setAttribute('r', (b.r0 + (b.r1 - b.r0) * e).toFixed(1));
      b.c.setAttribute('opacity', ((1 - b.t) * (1 - b.t) * 0.9).toFixed(2));
    }

    // target lock: brackets close in on the order
    if (this.lockOn || this.lockT > 0) {
      this.lockT = this.lockOn ? Math.min(1, this.lockT + dt * 1.6) : Math.max(0, this.lockT - dt * 2.5);
      const e = 1 - Math.pow(1 - this.lockT, 3);
      const sc = 2.4 - 1.4 * e;
      const rot = this.lockOn ? 45 * (1 - e) : 0;
      const pulse = this.lockOn && this.lockT >= 1 ? 1 + 0.06 * Math.sin(this.time * 8) : 1;
      this.lock.setAttribute('transform', `translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${(sc * pulse).toFixed(3)})`);
      this.lock.setAttribute('opacity', (this.lockOn ? Math.min(1, this.lockT * 3) : this.lockT).toFixed(2));
    }

    // the fault ahead: a jagged, flickering arc on the route
    this.stormTick -= dt;
    if (this.stormOn || this.stormFade > 0) {
      if (!this.stormOn) this.stormFade = Math.max(0, this.stormFade - dt * 1.5);
      if (this.stormTick <= 0) {
        this.stormTick = 0.07;
        const pts: string[] = [];
        for (let i = 0; i <= 22; i++) {
          const aa = this.stormA + i * 0.8;
          const rr = R_RING + (Math.random() - 0.5) * (i % 2 ? 26 : 12) * (this.stormOn ? 1 : this.stormFade);
          const [x, y] = pol(rr, aa);
          pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        const p = pts.join(' ');
        this.storm.setAttribute('points', p);
        this.stormGlow.setAttribute('points', p);
      }
      const op = (this.stormOn ? 0.75 + 0.25 * Math.sin(this.time * 20) : this.stormFade).toFixed(2);
      this.storm.setAttribute('opacity', op);
      this.stormGlow.setAttribute('opacity', op);
      if (!this.stormOn && this.stormFade <= 0) { this.storm.setAttribute('points', ''); this.stormGlow.setAttribute('points', ''); }
    }

    // centre readout
    if (this.callT > 0) {
      this.callT -= dt;
      if (this.callT <= 0) { this.cCall.className = 'rc-call'; this.root.classList.remove('calling'); }
    }
    const si = done ? 5 : sim.stage;
    if (!flying) {
      if (this.lastStage !== -2) { this.cId.textContent = 'TC'; this.cName.textContent = 'Standing by'; this.lastStage = -2; this.retrigger(); }
      this.cSub.textContent = 'Set the order to begin';
    } else {
      if (this.lastStage !== si) {
        this.lastStage = si;
        this.cId.textContent = STAGES[si].id;
        this.cName.textContent = STAGES[si].name;
        this.retrigger();
      }
      this.cSub.textContent = done ? `Closed · day ${Math.round(sim.day)}` : sim.phase === 'decision' ? `Holding · day ${sim.day.toFixed(1)}` : `${Math.round(sim.t * 100)}% · day ${Math.floor(sim.day)}`;
    }
    this.root.classList.toggle('complete', done);
    this.root.classList.toggle('paused', sim.paused);
  }

  private retrigger() {
    const c = this.cId.parentElement!;
    c.classList.remove('swap');
    void c.offsetWidth;
    c.classList.add('swap');
  }
}
