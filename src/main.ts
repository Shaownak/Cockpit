import '@fontsource/b612/400.css';
import '@fontsource/b612/700.css';
import './style.css';

import { CONFIG } from './config';
import { Sim, type SimEvent } from './sim/engine';
import { FAULT_PLANS, MARKETS, PACES, PRODUCTS, QTYS, STAGES, WINDOWS } from './sim/data';
import { buildFrame } from './console/Frame';
import { Reticle } from './console/Reticle';
import { Panels } from './console/Panels';
import { Decision } from './console/Decision';
import { Overlays } from './ui/Overlays';
import { Sound } from './audio/Sound';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);

function boot() {
  const stage = $('stage');
  const host = $('console');
  const sim = new Sim();
  const sound = new Sound(params.get('sound') === '0' ? false : CONFIG.sound);

  buildFrame(host);
  const reticle = new Reticle(host);
  const decision = new Decision(host);
  const overlays = new Overlays($('overlay'), $('help'));
  let attract = false;
  let idle = 0;
  let landedAt = 0;
  let seed = Number(params.get('seed') ?? Math.floor(Math.random() * 1e6));
  let cardAt = 0; // when the decision card opens, after the target lock has landed

  /* ------------------------------------------------------------ fit the stage */
  const fit = () => {
    const w = window.innerWidth, h = window.innerHeight;
    const s = Math.min(w / 1920, h / 1080);
    stage.style.transform = `translate(${(w - 1920 * s) / 2}px, ${(h - 1080 * s) / 2}px) scale(${s})`;
  };
  window.addEventListener('resize', fit);
  fit();

  /* ------------------------------------------------------------ flight control */
  const setMode = () => {
    stage.classList.toggle('sheet-open', overlays.open);
    stage.classList.toggle('attract', attract);
  };
  const setTint = (sev: string) => {
    stage.classList.remove('tint-caution', 'tint-warning', 'tint-advisory');
    if (sev) stage.classList.add('tint-' + sev);
  };
  const takeoff = (auto = false) => {
    const c = overlays.choice;
    seed = (seed * 1103515245 + 12345) % 2147483647;
    reticle.reset();
    panels.reset();
    decision.hideNow();
    setTint('');
    sim.start({ market: c.market, product: c.product, qty: c.qty, window: c.window, plan: c.plan, autopilot: auto || c.autopilot, seed });
    if (auto) sim.rateIdx = CONFIG.attractRateIndex;
    overlays.hide();
    overlays.toggleHelp(false);
    reticle.callout('Order away', 'good', 2.2);
    reticle.ringFlash();
    stage.classList.remove('spinup'); void stage.offsetWidth; stage.classList.add('spinup');
    sound.engineLevel(sim.pace + 1);
    setMode();
  };
  const toPlan = () => {
    attract = false;
    sim.reset();
    reticle.reset();
    panels.reset();
    decision.hideNow();
    overlays.showPlan();
    sound.engineLevel(0);
    idle = 0;
    setTint('');
    setMode();
  };
  const startAttract = () => {
    attract = true;
    const r = () => Math.random();
    overlays.choice = {
      market: MARKETS[Math.floor(r() * MARKETS.length)], product: PRODUCTS[Math.floor(r() * PRODUCTS.length)],
      qty: QTYS[1 + Math.floor(r() * 3)], window: WINDOWS[Math.floor(r() * WINDOWS.length)],
      plan: FAULT_PLANS[0], autopilot: true,
    };
    takeoff(true);
    sim.setPace(Math.floor(r() * 3));
    setMode();
  };
  const leaveAttract = () => {
    if (!attract) return false;
    overlays.choice.autopilot = false;
    toPlan();
    return true;
  };

  const choose = (k: string) => { if (sim.decide(k, 'pilot')) sound.click(); };
  decision.onChoose = choose;
  overlays.onTakeoff = () => takeoff(false);
  overlays.onAgain = (same) => {
    if (same) { attract = false; overlays.choice.plan = FAULT_PLANS[0]; takeoff(false); }
    else toPlan();
  };

  const live = () => sim.phase !== 'preflight' && sim.phase !== 'landed';
  const actions = {
    autopilot: () => { if (live()) { sim.setAutopilot(!sim.autopilot); sound.click(); } },
    pace: (i: number) => {
      if (!live()) return;
      sim.setPace(i); sound.click(); sound.engineLevel(i + 1);
      reticle.callout(`${PACES[i].label} pace`, i === 2 ? 'alert' : 'info', 1.4);
    },
    rate: () => { if (live()) { sim.cycleRate(); sound.click(); } },
    inject: () => { if (sim.inject()) { sound.click(); reticle.callout('Fault on the route ahead', 'alert', 1.6); } },
    pause: () => { if (live()) { sim.paused = !sim.paused; sound.click(); } },
    reset: () => { toPlan(); sound.click(); },
    sound: () => { sound.setEnabled(!sound.enabled); },
    full: () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => undefined);
      else document.exitFullscreen().catch(() => undefined);
    },
    help: () => overlays.toggleHelp(),
  };
  const panels = new Panels(host, actions);

  /* ------------------------------------------------------------ input */
  window.addEventListener('keydown', (e) => {
    sound.unlock();
    idle = 0;
    if (e.repeat && !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    if (leaveAttract()) { e.preventDefault(); return; }
    const k = e.key.toLowerCase();
    if (k === 'h' || (k === 'escape' && overlays.helpOpen)) { overlays.toggleHelp(); return; }
    if (k === 'f') { actions.full(); return; }
    if (k === 'm') { actions.sound(); return; }
    if (k === 'd' && e.shiftKey) { $('debug').hidden = !$('debug').hidden; return; }
    if (sim.phase === 'preflight') {
      const onButton = document.activeElement instanceof HTMLButtonElement && document.activeElement.classList.contains('chip');
      if ((k === ' ' || k === 'enter') && !onButton) { e.preventDefault(); takeoff(false); }
      return;
    }
    if (sim.phase === 'landed') {
      if (k === ' ' || k === 'enter') { e.preventDefault(); toPlan(); }
      if (k === 'n') overlays.onAgain(true);
      return;
    }
    if (k === 'r') { actions.reset(); return; }
    if (sim.phase === 'decision' && (k === 'a' || k === 'b' || k === 'c')) { choose(k.toUpperCase()); return; }
    if (k === 'enter' && sim.phase === 'decision') { e.preventDefault(); if (sim.acceptAi()) sound.click(); return; }
    if (k === ' ') { e.preventDefault(); actions.pause(); return; }
    if (k === 'p') { actions.autopilot(); return; }
    if (k === 'arrowup' || k === 'w') { e.preventDefault(); actions.pace(Math.min(2, sim.pace + 1)); return; }
    if (k === 'arrowdown' || k === 's') { e.preventDefault(); actions.pace(Math.max(0, sim.pace - 1)); return; }
    if (k === 't') { actions.rate(); return; }
    if (k === 'x') { actions.inject(); return; }
  });
  window.addEventListener('pointerdown', (e) => {
    sound.unlock();
    idle = 0;
    if (attract) { e.preventDefault(); e.stopPropagation(); leaveAttract(); }
  }, { capture: true });

  /* ------------------------------------------------------------ engine events to the console */
  const handle = (ev: SimEvent) => {
    switch (ev.type) {
      case 'stage':
        if (ev.index > 0) {
          reticle.callout(`${STAGES[ev.index].id} ${STAGES[ev.index].name}`, 'info', 2.2);
          reticle.burst(0, 0, 60, 118, 0.9);
          sound.chord();
        }
        break;
      case 'exchange': {
        const e = ev.ev;
        reticle.exchange(e.kind, e.from, e.to, e.rail, !!e.coupling || !!e.lock);
        sound.data();
        if (e.coupling) reticle.callout('Gold seal releases the cutting file', 'good', 2.6);
        break;
      }
      case 'gate':
        reticle.setGate(ev.id, ev.state);
        if (ev.state === 'clear') { reticle.callout(`Gate ${ev.id + 1} cleared`, 'good', 2.2); sound.chord(); }
        else reticle.callout(`Gate ${ev.id + 1} · compliance check`, 'alert', 2.2);
        break;
      case 'fault': {
        const a = ev.fault;
        reticle.fault(a.def);
        if (a.def.gate !== undefined) reticle.setGate(a.def.gate, 'hold');
        setTint(a.def.severity);
        if (a.def.severity === 'warning') sound.warning(); else if (a.def.severity === 'caution') sound.caution(); else sound.advisory();
        // the lock lands first, then the card opens
        cardAt = performance.now() + 850;
        break;
      }
      case 'resolved':
        cardAt = 0;
        decision.close(ev.option.key);
        reticle.resolved(ev.option.resolve);
        setTint('');
        panels.note(`${ev.by === 'autopilot' ? 'Autopilot' : 'You'} chose ${ev.option.key}: ${ev.option.done}.`);
        reticle.callout(ev.option.resolve === 'detour' ? `${ev.option.key} · rerouted` : ev.option.resolve === 'through' ? `${ev.option.key} · carrying on` : `${ev.option.key} · cleared`, 'good', 2);
        sound.chord();
        break;
      case 'notice':
        // a notification: the order keeps flying
        reticle.callout(ev.def.code, 'alert', 3.2);
        panels.note(`${ev.def.title}. ${ev.def.notice}`, 9, 'notification');
        sound.advisory();
        break;
      case 'lock':
        reticle.callout('Sales month locked', 'good', 2.6);
        reticle.ringFlash();
        sound.swell();
        break;
      case 'cash':
        reticle.callout('Cash realised', 'good', 2.4);
        reticle.ringFlash();
        sound.chord();
        break;
      case 'touchdown':
        reticle.callout('Order closed', 'good', 3);
        reticle.ringFlash();
        sound.touchdown();
        sound.engineLevel(0);
        break;
      case 'landed':
        landedAt = performance.now();
        overlays.showDebrief(sim, attract);
        setMode();
        idle = 0;
        break;
    }
  };

  /* ------------------------------------------------------------ test and rehearsal hooks */
  const plan = params.get('plan');
  if (plan) overlays.choice.plan = FAULT_PLANS.find((p) => p.id === plan) ?? overlays.choice.plan;
  if (params.get('ap') === '1') overlays.choice.autopilot = true;
  (window as unknown as { FD: unknown }).FD = { sim, reticle, overlays, takeoff, toPlan, startAttract, choose };

  toPlan();
  if (params.get('autostart') === '1') {
    takeoff(false);
    const ff = Number(params.get('ff') ?? 0);
    for (let t = 0; t < ff; t += 50) { sim.step(50); for (const ev of sim.out.splice(0)) if (ev.type !== 'exchange') handle(ev); }
  }
  if (params.get('attract') === '1') startAttract();
  window.setTimeout(() => stage.classList.remove('booting'), 2000);

  /* ------------------------------------------------------------ loop */
  let last = performance.now();
  let fpsAcc = 0, fpsN = 0, fps = 60;
  const loop = (now: number) => {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // the first rAF stamp can precede performance.now()
    last = now;
    sim.step(dt * 1000);
    for (const ev of sim.out.splice(0)) handle(ev);

    // idle: the order form or the debrief left alone long enough starts a demo flight
    if (sim.phase === 'preflight' || sim.phase === 'landed') {
      idle += dt;
      if (!attract && idle > CONFIG.idleSeconds) startAttract();
      if (attract && sim.phase === 'landed' && now - landedAt > 9000) startAttract();
    }

    if (sim.phase === 'decision' && sim.active && !decision.showing(sim.active)) {
      if (!cardAt) cardAt = now + 850;
      if (now >= cardAt) { decision.show(sim, sim.active); cardAt = 0; }
    }

    const fdt = sim.paused ? 0 : dt;
    reticle.frame(fdt, sim);
    panels.frame(fdt, sim, { attract, sound: sound.enabled });
    decision.frame(fdt, sim);
    stage.classList.toggle('paused', sim.paused);

    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) {
      fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      if (!$('debug').hidden) $('debug').textContent = `${fps.toFixed(0)} fps\n${sim.phase} · ${STAGES[sim.stage]?.id} t ${sim.t.toFixed(2)}\nday ${sim.day.toFixed(1)}`;
    }
    (window as unknown as { FD_FPS: number }).FD_FPS = fps;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void document.fonts.ready.then(boot, boot);
