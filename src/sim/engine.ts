/* The flight engine: one order flown from enquiry to cash. Pure logic, no DOM.
   step(dt) advances real milliseconds; the renderers read the state and drain `out`. */
import {
  FAULT_BY_ID, FAULTS, HANDOVER_PLAN_DAYS, MARGIN_RATE, PACES, RATES, STAGES, STAGE_EVENTS,
  type FaultDef, type FaultOption, type FaultPlan, type Market, type PaceIndex, type PartnerId,
  type ProcessId, type Product, type Severity, type ShipWindow, type StageEvent, type StageId,
} from './data';

export interface Setup {
  market: Market;
  product: Product;
  qty: number;
  window: ShipWindow;
  plan: FaultPlan;
  autopilot: boolean;
  seed: number;
}

export type Phase = 'preflight' | 'flight' | 'decision' | 'rollout' | 'landed';
export type AlertLevel = Severity | 'memo';
export interface Alert { key: string; level: AlertLevel; text: string; at: number; ttl?: number }
export interface LogLine { day: number; text: string; kind: 'data' | 'goods' | 'money' | 'control' | 'alert' | 'ai' }

export interface OptionView {
  opt: FaultOption;
  score: number;
  cost: number;
  slackAfter: number;
  marginAfter: number;
}
export interface ActiveFault {
  def: FaultDef;
  options: OptionView[];
  aiKey: FaultOption['key'];
  reasons: string[];
  openedAt: number;
  countdown: number; // ms left before the autopilot acts
  holdDays: number;
}
export interface Decision {
  faultId: string;
  code: string;
  key: FaultOption['key'];
  aiKey: FaultOption['key'];
  by: 'pilot' | 'autopilot';
  ms: number;
  cost: number;
  days: number;
  holdDays: number;
}
interface Penalty { stage: StageId; at: number; code: string; text: string; costPct: number; days: number; fired: boolean; source: string }
interface Scheduled { id: string; stage: StageId; at: number; fired: boolean }

export type SimEvent =
  | { type: 'exchange'; ev: StageEvent; text: string; record?: string; stage: StageId }
  | { type: 'stage'; index: number }
  | { type: 'fault'; fault: ActiveFault }
  | { type: 'resolved'; fault: FaultDef; option: FaultOption; by: 'pilot' | 'autopilot' }
  | { type: 'penalty'; code: string; text: string }
  | { type: 'gate'; id: 0 | 1; state: 'hold' | 'clear' }
  | { type: 'lock' }
  | { type: 'cash' }
  | { type: 'touchdown' }
  | { type: 'landed' };

export const HOLD_MS_PER_DAY = 5000;
export const AUTOPILOT_MS = 7000;
export const ROLLOUT_MS = 3200;

/* deterministic random */
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const money = (n: number) => (n < 0 ? '−$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US');
export const money2 = (n: number) => '$' + n.toFixed(2);

const TOTAL_MS = STAGES.reduce((s, x) => s + x.ms, 0);
export const STAGE_U: { start: number; len: number }[] = (() => {
  let c = 0;
  return STAGES.map((s) => { const r = { start: c / TOTAL_MS, len: s.ms / TOTAL_MS }; c += s.ms; return r; });
})();

export class Sim {
  setup!: Setup;
  phase: Phase = 'preflight';
  paused = false;
  stage = 0;
  t = 0;
  day = 0;
  delayDays = 0;
  holdDaysTotal = 0;
  costs = 0;
  paceCost = 0;
  pace: PaceIndex = 1;
  rateIdx = 0;
  autopilot = false;
  elapsed = 0;
  rollMs = 0;
  handoverDay: number | null = null;
  cash = 0;
  locked = false;
  records = 0;
  reworked = false;
  gates: ('idle' | 'hold' | 'clear')[] = ['idle', 'idle'];
  processes = new Set<ProcessId>();
  partners = new Set<PartnerId>();
  stageState: ('pending' | 'active' | 'done')[] = STAGES.map(() => 'pending');
  alerts: Alert[] = [];
  log: LogLine[] = [];
  decisions: Decision[] = [];
  active: ActiveFault | null = null;
  masterWarning = false;
  masterCaution = false;
  lastExchange: { text: string; at: number; kind: string } | null = null;
  out: SimEvent[] = [];
  private fired = new Set<string>();
  private scheduled: Scheduled[] = [];
  private penalties: Penalty[] = [];
  private rand: () => number = Math.random;

  /* ------------------------------------------------------------ derived */
  get value() { return this.setup.qty * this.setup.product.fob; }
  get factFob() { return Math.round((this.setup.product.fob - this.setup.product.fob * MARGIN_RATE) * 100) / 100; }
  get factValue() { return this.setup.qty * this.factFob; }
  get baseMargin() { return this.value - this.factValue; }
  get margin() { return this.baseMargin - this.costs; }
  get marginPct() { return (this.margin / this.value) * 100; }
  get rate() { return RATES[this.rateIdx]; }
  get scale() { return (this.setup.window.days - this.setup.window.buffer) / HANDOVER_PLAN_DAYS; }
  get cartons() { return Math.ceil(this.setup.qty / this.setup.product.perCarton); }
  get fabricM() { return Math.round(this.setup.qty * 1.42 * 1.05); }

  stageDays(i: number, pace: PaceIndex = this.pace) {
    const s = STAGES[i];
    if (s.id === '7.0') return s.planDays;
    return s.planDays * this.scale * (s.paced ? PACES[pace].dayFactor : 1);
  }
  /* day the cargo is handed over, as things stand */
  get projectedHandover() {
    if (this.handoverDay !== null) return this.handoverDay;
    let d = this.day;
    if (this.stage <= 4) {
      d += (1 - this.t) * this.stageDays(this.stage);
      for (let i = this.stage + 1; i <= 4; i++) d += this.stageDays(i);
    }
    return d;
  }
  get slack() { return this.setup.window.days - this.projectedHandover; }
  get confidence() {
    const b = this.setup.window.buffer;
    const s = this.slack;
    let c = s >= b ? 97 : s >= 0 ? 57 + (40 * s) / b : 57 + s * 6;
    if (this.active) c -= this.active.def.severity === 'warning' ? 34 : this.active.def.severity === 'caution' ? 22 : 10;
    return Math.max(3, Math.min(98, c));
  }
  /* 0..1 along the whole route */
  get progress() {
    if (this.phase === 'preflight') return 0;
    if (this.phase === 'rollout' || this.phase === 'landed') return 1;
    const u = STAGE_U[this.stage];
    return u.start + this.t * u.len;
  }
  get pacePcsPerDay() {
    const prodDays = this.stageDays(3);
    return this.setup.qty / prodDays;
  }

  /* ------------------------------------------------------------ lifecycle */
  start(setup: Setup) {
    this.setup = setup;
    this.rand = rng(setup.seed);
    this.phase = 'flight';
    this.paused = false;
    this.stage = 0; this.t = 0; this.day = 0; this.delayDays = 0; this.holdDaysTotal = 0;
    this.costs = 0; this.paceCost = 0; this.pace = 1; this.elapsed = 0; this.rollMs = 0;
    this.autopilot = setup.autopilot;
    this.handoverDay = null; this.cash = 0; this.locked = false; this.records = 0; this.reworked = false;
    this.gates = ['idle', 'idle'];
    this.processes = new Set(['2.0']);
    this.partners = new Set();
    this.stageState = STAGES.map((_, i) => (i === 0 ? 'active' : 'pending'));
    this.alerts = []; this.log = []; this.decisions = []; this.active = null;
    this.masterWarning = false; this.masterCaution = false; this.lastExchange = null;
    this.out = [{ type: 'stage', index: 0 }];
    this.fired = new Set();
    this.penalties = [];
    this.scheduled = this.planFaults(setup.plan).map((id) => {
      const f = FAULT_BY_ID[id];
      return { id, stage: f.stage, at: f.at, fired: false };
    });
    this.addLog(`Order ORD-27-0418 away · ${setup.qty.toLocaleString('en-US')} pcs ${setup.product.label.toLowerCase()} for ${setup.market.label}`, 'data');
    this.memo('ORDER AWAY · TAKEOFF', 'takeoff');
  }

  reset() { this.phase = 'preflight'; this.active = null; this.out = []; this.alerts = []; }

  private planFaults(plan: FaultPlan): string[] {
    if (plan.faults !== 'random') return [...plan.faults];
    const n = this.rand() < 0.5 ? 2 : 3;
    const pool = FAULTS.filter((f) => f.id !== 'qc'); // inline QC comes from the thrust you fly
    const picked: string[] = [];
    const stages = new Set<string>();
    let guard = 0;
    while (picked.length < n && guard++ < 50) {
      const total = pool.reduce((s, f) => s + f.weight, 0);
      let r = this.rand() * total;
      const f = pool.find((x) => (r -= x.weight) <= 0) ?? pool[0];
      if (picked.includes(f.id) || stages.has(f.stage)) continue;
      picked.push(f.id); stages.add(f.stage);
    }
    return picked;
  }

  /* ------------------------------------------------------------ inputs */
  setPace(p: number) { if (p >= 0 && p <= 2) this.pace = p as PaceIndex; }
  cycleRate() { this.rateIdx = (this.rateIdx + 1) % RATES.length; }
  setAutopilot(on: boolean) {
    this.autopilot = on;
    if (on && this.active) this.active.countdown = AUTOPILOT_MS;
  }
  ack() { this.masterWarning = false; this.masterCaution = false; }

  /* Put a fault on the route just ahead, from the stage being flown. */
  inject(): boolean {
    if (this.phase !== 'flight') return false;
    const sid = STAGES[this.stage].id;
    const taken = new Set([...this.scheduled.map((s) => s.id), ...this.decisions.map((d) => d.faultId)]);
    let cands = FAULTS.filter((f) => f.stage === sid && !taken.has(f.id));
    let stage = sid;
    let at = Math.min(0.95, this.t + 0.05);
    if (!cands.length && this.stage < 5) {
      stage = STAGES[this.stage + 1].id;
      cands = FAULTS.filter((f) => f.stage === stage && !taken.has(f.id));
      at = 0.1;
    }
    if (!cands.length || this.t > 0.93) return false;
    const f = cands[Math.floor(this.rand() * cands.length)];
    this.scheduled.push({ id: f.id, stage, at, fired: false });
    return true;
  }

  decide(key: string, by: 'pilot' | 'autopilot' = 'pilot'): boolean {
    const a = this.active;
    if (this.phase !== 'decision' || !a) return false;
    const view = a.options.find((o) => o.opt.key === key);
    if (!view) return false;
    const o = view.opt;
    this.costs += view.cost;
    this.day += o.days;
    this.delayDays += o.days;
    this.decisions.push({
      faultId: a.def.id, code: a.def.code, key: o.key, aiKey: a.aiKey, by,
      ms: this.elapsed - a.openedAt, cost: view.cost, days: o.days, holdDays: a.holdDays,
    });
    if (o.risk && this.rand() < o.risk.p) {
      const st = STAGES.findIndex((s) => s.id === o.risk!.stage);
      let at = o.risk.at;
      if (st === this.stage && at <= this.t) at = Math.min(0.97, this.t + 0.06);
      this.penalties.push({ ...o.risk, at, fired: false, source: a.def.id });
    }
    this.alerts = this.alerts.filter((x) => x.key !== 'fault:' + a.def.id);
    this.memo(`RESOLVED · OPTION ${o.key}${by === 'autopilot' ? ' · A/P' : ''}`, 'res:' + a.def.id);
    this.addLog(`${by === 'autopilot' ? 'Autopilot' : 'Pilot'} chose ${o.key}: ${o.done}`, 'ai');
    this.out.push({ type: 'resolved', fault: a.def, option: o, by });
    this.active = null;
    this.masterWarning = false; this.masterCaution = false;
    this.phase = 'flight';
    return true;
  }

  acceptAi() { return this.active ? this.decide(this.active.aiKey, 'pilot') : false; }

  /* ------------------------------------------------------------ step */
  step(dtMs: number) {
    if (this.paused || this.phase === 'preflight' || this.phase === 'landed') return;
    const dt = Math.min(dtMs, 100) * this.rate;
    this.elapsed += dt;
    this.alerts = this.alerts.filter((a) => (a.ttl ? this.elapsed - a.at < a.ttl : a.level !== 'memo' || this.elapsed - a.at < 14000));

    if (this.phase === 'decision' && this.active) {
      const hd = dt / HOLD_MS_PER_DAY;
      this.day += hd; this.holdDaysTotal += hd; this.active.holdDays += hd;
      if (this.autopilot) {
        this.active.countdown -= dt;
        if (this.active.countdown <= 0) this.decide(this.active.aiKey, 'autopilot');
      }
      return;
    }
    if (this.phase === 'rollout') {
      this.rollMs += dt;
      if (this.rollMs >= ROLLOUT_MS) { this.phase = 'landed'; this.out.push({ type: 'landed' }); }
      return;
    }

    const st = STAGES[this.stage];
    const pace = PACES[this.pace];
    const eff = st.paced ? pace.speed : 1;
    const tEnd = Math.min(1, this.t + (dt * eff) / st.ms);

    // fire whatever lies between t and tEnd, in route order; a fault stops the clock
    for (;;) {
      const next = this.nextItem(this.t, tEnd);
      if (!next) break;
      this.advance(next.at);
      if (next.kind === 'event') this.fireEvent(next.ev!, next.key!);
      else if (next.kind === 'penalty') this.firePenalty(next.pen!);
      else { this.openFault(next.sch!); return; }
    }
    this.advance(tEnd);

    if (this.t >= 1) {
      this.stageState[this.stage] = 'done';
      if (this.stage === 4 && this.handoverDay === null) this.handoverDay = this.day;
      if (this.stage >= STAGES.length - 1) {
        this.phase = 'rollout'; this.rollMs = 0;
        this.out.push({ type: 'touchdown' });
        this.addLog('Touchdown · order closed, cash in the bank', 'money');
        this.memo('TOUCHDOWN · ORDER CLOSED', 'td');
        return;
      }
      this.stage++; this.t = 0;
      this.stageState[this.stage] = 'active';
      this.processes.add(STAGES[this.stage].id);
      this.out.push({ type: 'stage', index: this.stage });
      // flying the factory flat out brings line defects with it
      if (STAGES[this.stage].id === '5.0' && this.setup.plan.faults === 'random'
        && !this.scheduled.some((s) => s.id === 'qc')) {
        const p = this.pace === 2 ? 0.85 : this.pace === 1 ? 0.25 : 0.05;
        if (this.rand() < p) this.scheduled.push({ id: 'qc', stage: '5.0', at: 0.58, fired: false });
      }
    }
  }

  private advance(tTo: number) {
    const st = STAGES[this.stage];
    const dtT = tTo - this.t;
    if (dtT <= 0) return;
    this.day += dtT * this.stageDays(this.stage);
    if (st.paced) {
      const c = dtT * PACES[this.pace].costPctPerPacedStage * this.value;
      this.costs += c; this.paceCost += c;
    }
    this.t = tTo;
  }

  private nextItem(t0: number, t1: number) {
    const sid = STAGES[this.stage].id;
    let best: { at: number; kind: 'event' | 'fault' | 'penalty'; ev?: StageEvent; key?: string; sch?: Scheduled; pen?: Penalty } | null = null;
    STAGE_EVENTS[sid].forEach((ev, k) => {
      const key = sid + ':' + k;
      if (this.fired.has(key) || ev.t > t1 || ev.t < t0) return;
      if (!best || ev.t < best.at) best = { at: ev.t, kind: 'event', ev, key };
    });
    for (const s of this.scheduled) {
      if (s.fired || s.stage !== sid || s.at > t1 || s.at < t0) continue;
      if (!best || s.at <= best.at) best = { at: s.at, kind: 'fault', sch: s };
    }
    for (const p of this.penalties) {
      if (p.fired || p.stage !== sid || p.at > t1 || p.at < t0) continue;
      if (!best || p.at < best.at) best = { at: p.at, kind: 'penalty', pen: p };
    }
    return best as typeof best | null;
  }

  fill(s: string) {
    return s
      .replace('{buyerFob}', money2(this.setup.product.fob))
      .replace('{factFob}', money2(this.factFob))
      .replace('{targetFob}', money2(this.setup.product.fob - 0.12))
      .replace('{qty}', this.setup.qty.toLocaleString('en-US'))
      .replace('{halfQty}', Math.round(this.setup.qty / 2).toLocaleString('en-US'))
      .replace('{fabricM}', this.fabricM.toLocaleString('en-US'))
      .replace('{fabric}', ({ denim: 'denim', shirt: 'woven poplin', hoodie: 'brushed fleece', polo: 'pique knit' } as Record<string, string>)[this.setup.product.id] ?? 'knit jersey')
      .replace('{cartons}', this.cartons.toLocaleString('en-US'))
      .replace('{value}', money(this.value))
      .replace('{factValue}', money(this.factValue));
  }

  private fireEvent(ev: StageEvent, key: string) {
    this.fired.add(key);
    const sid = STAGES[this.stage].id;
    let label = ev.label;
    if (ev.record?.includes('final pass') && this.reworked) label = 'Re-inspection after rework: pass';
    const text = this.fill(label);
    const record = ev.record ? this.fill(ev.record) : undefined;
    if (ev.from) this.partners.add(ev.from);
    if (ev.to) this.partners.add(ev.to);
    if (ev.rail) this.processes.add(ev.rail);
    if (record) this.records++;
    this.lastExchange = { text, at: this.elapsed, kind: ev.kind };
    this.addLog(record ? `${text} · ${record}` : text, ev.kind);
    this.out.push({ type: 'exchange', ev, text, record, stage: sid });
    if (ev.gate) {
      this.gates[ev.gate.id] = ev.gate.state;
      this.out.push({ type: 'gate', id: ev.gate.id, state: ev.gate.state });
      if (ev.gate.state === 'hold') this.memo(`GATE ${ev.gate.id + 1} ARMED · COMPLIANCE CHECK`, 'gate' + ev.gate.id);
      else this.memo(`GATE ${ev.gate.id + 1} CLEARED`, 'gate' + ev.gate.id);
    }
    if (ev.lock) { this.locked = true; this.memo('SALES MONTH LOCKED', 'lock'); this.out.push({ type: 'lock' }); }
    if (ev.cash) { this.cash = 1; this.memo('CASH REALISED', 'cash'); this.out.push({ type: 'cash' }); }
  }

  private firePenalty(p: Penalty) {
    p.fired = true;
    const c = p.costPct * this.value;
    this.costs += c; this.day += p.days; this.delayDays += p.days;
    if (p.stage === '5.0') this.reworked = true;
    this.alerts.push({ key: 'pen:' + p.code, level: 'caution', text: p.code, at: this.elapsed, ttl: 16000 });
    this.masterCaution = true;
    this.addLog(`${p.text} ${money(c)}${p.days ? `, +${p.days} d` : ''}`, 'alert');
    this.out.push({ type: 'penalty', code: p.code, text: p.text });
  }

  private openFault(s: Scheduled) {
    s.fired = true;
    const def = FAULT_BY_ID[s.id];
    this.partners.add(def.partner);
    if (def.rail) this.processes.add(def.rail);
    if (def.gate !== undefined) { this.gates[def.gate] = 'hold'; }
    const views = this.scoreOptions(def);
    const best = views.reduce((a, b) => (b.score > a.score ? b : a));
    this.active = {
      def, options: views, aiKey: best.opt.key, reasons: this.reasons(def, views, best),
      openedAt: this.elapsed, countdown: AUTOPILOT_MS, holdDays: 0,
    };
    this.phase = 'decision';
    this.alerts.push({ key: 'fault:' + def.id, level: def.severity, text: def.code, at: this.elapsed });
    if (def.severity === 'warning') this.masterWarning = true; else this.masterCaution = true;
    this.addLog(`${def.code}`, 'alert');
    this.addLog(`Copilot recommends ${best.opt.key}: ${best.opt.label}`, 'ai');
    this.out.push({ type: 'fault', fault: this.active });
  }

  scoreOptions(def: FaultDef): OptionView[] {
    const slack = this.slack;
    const afterHandover = this.stage >= 5;
    return def.options.map((opt) => {
      const late = afterHandover ? 0 : Math.max(0, opt.days - Math.max(0, slack)) * 7;
      const score = opt.conf - opt.costPct * 600 - late - opt.days * 0.8 - (opt.risk ? opt.risk.p * 30 : 0);
      const cost = opt.costPct * this.value;
      return { opt, score, cost, slackAfter: afterHandover ? slack : slack - opt.days, marginAfter: this.margin - cost };
    });
  }

  private reasons(def: FaultDef, views: OptionView[], best: OptionView): string[] {
    const o = best.opt;
    const r: string[] = [];
    const slack = Math.round(this.slack);
    if (this.stage < 5) {
      if (o.days === 0) r.push(`No days lost. Slack stays at ${slack} d.`);
      else if (o.days <= slack) r.push(`Adds ${o.days} d against ${slack} d of slack. The ship date holds.`);
      else r.push(`Adds ${o.days} d with ${slack} d of slack. Every other option is later.`);
    } else {
      r.push(o.days ? `Adds ${o.days} d to settlement. Handover is already done.` : 'No delay to settlement.');
    }
    const pts = (best.cost / this.value) * 100;
    r.push(best.cost > 0 ? `Costs ${money(best.cost)}, ${pts.toFixed(1)} of ${this.marginPct.toFixed(1)} margin points.` : 'Costs nothing today.');
    const risky = views.find((v) => v.opt.risk);
    if (risky && risky !== best) r.push(`Option ${risky.opt.key} carries a ${Math.round(risky.opt.risk!.p * 100)}% chance of ${risky.opt.risk!.code.toLowerCase()}.`);
    else {
      const second = [...views].sort((a, b) => b.score - a.score)[1];
      if (second) r.push(`Option ${second.opt.key} scores ${Math.round(best.score - second.score)} points lower on time, cost and risk.`);
    }
    void def;
    return r;
  }

  /* ------------------------------------------------------------ helpers */
  private memo(text: string, key: string) {
    this.alerts = this.alerts.filter((a) => a.key !== key);
    this.alerts.push({ key, level: 'memo', text, at: this.elapsed });
  }
  private addLog(text: string, kind: LogLine['kind']) {
    this.log.push({ day: this.day, text, kind });
    if (this.log.length > 60) this.log.shift();
  }

  /* summary for the debrief */
  summary() {
    const onTimeBy = this.setup.window.days - (this.handoverDay ?? this.projectedHandover);
    const pilot = this.decisions.filter((d) => d.by === 'pilot');
    const agreed = this.decisions.filter((d) => d.key === d.aiKey).length;
    return {
      onTimeBy,
      handover: this.handoverDay ?? this.projectedHandover,
      cashDay: this.day,
      value: this.value,
      baseMargin: this.baseMargin,
      paceCost: this.paceCost,
      decisionCost: this.decisions.reduce((s, d) => s + d.cost, 0),
      penaltyCost: this.costs - this.paceCost - this.decisions.reduce((s, d) => s + d.cost, 0),
      margin: this.margin,
      marginPct: this.marginPct,
      decisions: this.decisions,
      pilotDecisions: pilot.length,
      agreed,
      avgDecideS: pilot.length ? pilot.reduce((s, d) => s + d.ms, 0) / pilot.length / 1000 / this.rate : 0,
      holdDays: this.holdDaysTotal,
      records: this.records,
      partners: this.partners.size,
      processes: this.processes.size,
    };
  }
}
