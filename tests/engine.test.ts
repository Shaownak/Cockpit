import { describe, expect, it } from 'vitest';
import { Sim, type Setup } from '../src/sim/engine';
import { FAULT_PLANS, FAULTS, MARKETS, PRODUCTS, STAGES, WINDOWS } from '../src/sim/data';

const plan = (id: string) => FAULT_PLANS.find((p) => p.id === id)!;
const setup = (over: Partial<Setup> = {}): Setup => ({
  market: MARKETS[0], product: PRODUCTS[0], qty: 50000, window: WINDOWS[1],
  plan: plan('clean'), autopilot: true, seed: 7, ...over,
});
function fly(sim: Sim, maxMs = 600000) {
  let ms = 0;
  while (sim.phase !== 'landed' && ms < maxMs) { sim.step(50); ms += 50; }
  return ms;
}

describe('order economics', () => {
  it('tee order: $160,000 buyer, $144,000 factory, $16,000 margin (10%)', () => {
    const s = new Sim(); s.start(setup());
    expect(s.value).toBe(160000);
    expect(s.factFob).toBe(2.88);
    expect(Math.round(s.factValue)).toBe(144000);
    expect(Math.round(s.baseMargin)).toBe(16000);
  });
});

describe('clean flight', () => {
  it('lands with all six stages done, both gates cleared, cash realised, on plan', () => {
    const s = new Sim(); s.start(setup());
    fly(s);
    expect(s.phase).toBe('landed');
    expect(s.stageState.every((x) => x === 'done')).toBe(true);
    expect(s.gates).toEqual(['clear', 'clear']);
    expect(s.cash).toBe(1);
    expect(s.locked).toBe(true);
    expect(Math.round(s.handoverDay!)).toBe(82);
    expect(Math.round(s.day)).toBe(142);
    expect(Math.round(s.margin)).toBe(16000);
    expect(s.processes.size).toBe(9);
    expect(s.partners.size).toBe(9);
    expect(s.decisions).toHaveLength(0);
  });
  it('pace changes cost, never the delivery date', () => {
    const run = (p: number) => { const s = new Sim(); s.start(setup()); s.setPace(p); fly(s); return s; };
    const eco = run(0), crz = run(1), max = run(2);
    for (const s of [eco, crz, max]) expect(s.handoverDay!).toBeCloseTo(82, 5);
    expect(max.margin).toBeLessThan(crz.margin);
    expect(eco.margin).toBeGreaterThan(crz.margin);
  });
});

describe('faults and the copilot', () => {
  it('the seven cases carry the reviewed options, suggestions and costs', () => {
    const got = FAULTS.map((f) => {
      const s = new Sim(); s.start(setup());
      expect(STAGES.some((x) => x.id === f.stage)).toBe(true);
      const v = s.priceOptions(f);
      const best = v.length ? v.reduce((a, b) => (b.cost < a.cost ? b : a)) : null;
      return [f.id, best?.opt.key ?? null, ...v.map((x) => Math.round(x.cost))];
    });
    expect(got).toEqual([
      ['price', 'B', 1760, 640, 6000],
      ['audit', 'A', 4160, 6560],
      ['mill', 'A', 4800, 7680],
      ['qc', 'A', 1920],
      ['port', 'A', 2080],
      ['docs', 'A', 240],
      ['fx', null],
    ]);
  });
  it('the suggestions hold for every product and quantity', () => {
    for (const product of PRODUCTS) for (const qty of [20000, 200000]) for (const f of FAULTS.filter((x) => x.options.length > 1)) {
      const s = new Sim(); s.start(setup({ product, qty }));
      const v = s.priceOptions(f);
      expect(v.reduce((a, b) => (b.cost < a.cost ? b : a)).opt.key).toBe(f.id === 'price' ? 'B' : 'A');
    }
  });
  it('waiting for the pilot costs no days and no money, and any choice delivers on day 82', () => {
    const s = new Sim(); s.start(setup({ plan: plan('audit'), autopilot: false }));
    let guard = 0;
    while (s.phase !== 'decision' && guard++ < 10000) s.step(50);
    expect(s.phase).toBe('decision');
    expect(STAGES[s.stage].id).toBe('4.0');
    expect(s.gates[0]).toBe('hold');
    expect(s.masterWarning).toBe(true);
    expect(s.active!.aiKey).toBe('A');
    const { t, day, margin } = s;
    for (let i = 0; i < 2400; i++) s.step(50); // two minutes of thinking
    expect([s.phase, s.t, s.day, s.margin]).toEqual(['decision', t, day, margin]);
    expect(s.decide('B')).toBe(true);
    expect(s.decisions[0]).toMatchObject({ key: 'B', aiKey: 'A', by: 'pilot', days: 9 });
    expect(s.day).toBe(day);
    fly(s);
    expect(s.gates[0]).toBe('clear');
    expect(s.handoverDay!).toBeCloseTo(82, 5);
    expect(s.margin).toBeCloseTo(16000 - 6560, 0);
  });
  it('cargo is handed over on the promised day and cash lands at the payment term, for every window', () => {
    for (const window of WINDOWS) {
      const s = new Sim(); s.start(setup({ window }));
      const due = window.days - window.buffer;
      fly(s);
      const day = (text: string) => s.log.find((l) => l.text.startsWith(text))!.day;
      expect(day('Cargo handover')).toBe(due);
      expect(day('Invoice and document set')).toBe(due);
      expect(day('Payment realised')).toBe(due + 60);
      expect([s.handoverDay, s.cashDay, s.summary().cashDay, s.day]).toEqual([due, due + 60, due + 60, due + 60]);
    }
  });
  it('every case can be picked on the order form', () => {
    for (const f of FAULTS) {
      const s = new Sim(); s.start(setup({ plan: FAULT_PLANS.find((p) => p.faults !== 'random' && p.faults.includes(f.id))! }));
      fly(s);
      expect([...s.decisions.map((d) => d.faultId), ...s.notices.map((n) => n.id)]).toEqual([f.id]);
      expect(s.handoverDay).toBe(82);
    }
  });
  it('the dollar case notifies and the order flies on', () => {
    const s = new Sim(); s.start(setup({ plan: plan('fx'), autopilot: false }));
    fly(s);
    expect(s.phase).toBe('landed');
    expect(s.decisions).toHaveLength(0);
    expect(s.notices.map((n) => n.id)).toEqual(['fx']);
    expect(s.margin).toBeCloseTo(16000, 0);
  });
  it('autopilot takes the copilot suggestion after its countdown', () => {
    const s = new Sim(); s.start(setup({ plan: plan('mill'), autopilot: true }));
    fly(s);
    expect(s.decisions).toHaveLength(1);
    expect(s.decisions[0].by).toBe('autopilot');
    expect(s.decisions[0].key).toBe(s.decisions[0].aiKey);
  });
  it('random plans are deterministic for a seed and use distinct stages', () => {
    const a = new Sim(); a.start(setup({ plan: plan('random'), seed: 42 })); fly(a);
    const b = new Sim(); b.start(setup({ plan: plan('random'), seed: 42 })); fly(b);
    expect(a.summary()).toEqual(b.summary());
    expect(a.decisions.length).toBeGreaterThanOrEqual(2);
    const stages = a.decisions.filter((d) => d.faultId !== 'qc').map((d) => FAULTS.find((f) => f.id === d.faultId)!.stage);
    expect(new Set(stages).size).toBe(stages.length);
  });
  it('inject puts a fault on the route ahead', () => {
    const s = new Sim(); s.start(setup());
    for (let i = 0; i < 40; i++) s.step(50);
    expect(s.inject()).toBe(true);
    let guard = 0;
    while (s.phase !== 'decision' && guard++ < 4000) s.step(50);
    expect(s.phase).toBe('decision');
  });
  it('a 4x sim rate lands in a quarter of the time', () => {
    const s1 = new Sim(); s1.start(setup()); const m1 = fly(s1);
    const s4 = new Sim(); s4.start(setup()); s4.cycleRate(); s4.cycleRate(); const m4 = fly(s4);
    expect(m4).toBeLessThan(m1 / 3.5);
  });
});
