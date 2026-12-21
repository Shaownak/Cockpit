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
  it('tee order: $160,000 buyer, $149,000 factory, $11,000 margin', () => {
    const s = new Sim(); s.start(setup());
    expect(s.value).toBe(160000);
    expect(s.factFob).toBe(2.98);
    expect(Math.round(s.factValue)).toBe(149000);
    expect(Math.round(s.baseMargin)).toBe(11000);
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
    expect(Math.round(s.margin)).toBe(11000);
    expect(s.processes.size).toBe(9);
    expect(s.partners.size).toBe(9);
    expect(s.decisions).toHaveLength(0);
  });
  it('max thrust is earlier and costs margin; eco is later and saves', () => {
    const run = (p: number) => { const s = new Sim(); s.start(setup()); s.setPace(p); fly(s); return s; };
    const eco = run(0), crz = run(1), max = run(2);
    expect(max.handoverDay!).toBeLessThan(crz.handoverDay!);
    expect(eco.handoverDay!).toBeGreaterThan(crz.handoverDay!);
    expect(max.margin).toBeLessThan(crz.margin);
    expect(eco.margin).toBeGreaterThan(crz.margin);
  });
});

describe('faults and the copilot', () => {
  it('every fault has a valid stage, 2-3 options and a copilot pick', () => {
    for (const f of FAULTS) {
      expect(STAGES.some((s) => s.id === f.stage)).toBe(true);
      expect(f.options.length).toBeGreaterThanOrEqual(2);
      const s = new Sim(); s.start(setup());
      const v = s.scoreOptions(f);
      expect(v.length).toBe(f.options.length);
    }
  });
  it('audit fault holds gate 1, stops the clock and waits for the pilot', () => {
    const s = new Sim(); s.start(setup({ plan: plan('audit'), autopilot: false }));
    let guard = 0;
    while (s.phase !== 'decision' && guard++ < 10000) s.step(50);
    expect(s.phase).toBe('decision');
    expect(STAGES[s.stage].id).toBe('4.0');
    expect(s.gates[0]).toBe('hold');
    expect(s.masterWarning).toBe(true);
    expect(s.active!.aiKey).toBe('A');
    const t = s.t, day = s.day;
    for (let i = 0; i < 100; i++) s.step(50); // 5 s of holding = 1 day
    expect(s.phase).toBe('decision');
    expect(s.t).toBe(t);
    expect(s.day - day).toBeCloseTo(1, 5);
    expect(s.decide('B')).toBe(true);
    expect(s.decisions[0]).toMatchObject({ key: 'B', aiKey: 'A', by: 'pilot', days: 9 });
    fly(s);
    expect(s.gates[0]).toBe('clear');
    expect(s.handoverDay!).toBeGreaterThan(82 + 9);
    expect(s.margin).toBeCloseTo(11000 - 0.005 * 160000, 0);
  });
  it('autopilot takes the copilot pick after its countdown', () => {
    const s = new Sim(); s.start(setup({ plan: plan('lab'), autopilot: true }));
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
  it('a risky choice can bite later and cost margin', () => {
    let bitten = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = new Sim(); s.start(setup({ plan: plan('lab'), autopilot: false, seed }));
      let g = 0;
      while (s.phase !== 'decision' && g++ < 10000) s.step(50);
      s.decide('C');
      fly(s);
      if (s.margin < 11000 - 1) bitten++;
    }
    expect(bitten).toBeGreaterThan(3);
  });
  it('a 4x sim rate lands in a quarter of the time', () => {
    const s1 = new Sim(); s1.start(setup()); const m1 = fly(s1);
    const s4 = new Sim(); s4.start(setup()); s4.cycleRate(); s4.cycleRate(); const m4 = fly(s4);
    expect(m4).toBeLessThan(m1 / 3.5);
  });
});
