# TradeCorp OS · Order flight console

A neon-blue sci-fi control console, seen face on, that flies one garment order from the buyer's enquiry to cash in the bank. The centre is a targeting reticle: the order travels round a ring of six processes, past two compliance gates, while nine partners on the outer orbit send and receive its data, goods and money. Panels around it show the order, the schedule, a live feed, the checkpoints, production pace and what it costs to hold the delivery date. An AI copilot watches every step. When something goes wrong, the reticle locks on, the console turns amber or red and a decision card opens with the options and the copilot's suggestion. You choose, or let the autopilot take the suggestion. The delivery date never moves: every lost day is won back at a cost to the margin.

This is a separate codebase from the 3D expo simulation in the repository root. That project is untouched.

Every figure on screen is demo data.

## Open it

Download [`dist/TradeCorpOS_FlightDeck.html`](dist/TradeCorpOS_FlightDeck.html) and open it in Chrome or Edge. It is one self-contained file and needs no internet.

## Build it

```powershell
npm install
npm run dev        # http://localhost:5180
npm run build      # dist/TradeCorpOS_FlightDeck.html, one self-contained offline file
npm test           # engine unit tests
npm run shots      # after a build: offline screenshots of 14 key moments, console and fps check
```

`SHOTS_4K=1 npm run shots` adds 3840 × 2160 captures.

The build is one HTML file (about 180 KB) with the JS, CSS, the B612 font and all data inlined. It uses no WebGL, makes no network requests and works from a USB stick. The build fails if a banned client name ends up in the bundle.

### Kiosk

```
chrome.exe --kiosk --start-fullscreen --disable-pinch --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required "file:///C:/.../TradeCorpOS_FlightDeck.html"
```

## How a flight works

1. **Order form.** Pick the buyer market, product, quantity, ship window, the faults to meet (or let the copilot find them at random) and whether you or the autopilot make the calls. Take off.
2. **The ring.** Six arcs are the processes, clockwise from twelve o'clock: 2.0 Style and costing, 3.0 Sampling, 4.0 Order and sourcing, 5.0 Production and quality, 6.0 Shipment, 7.0 Finance and settlement. The order is the bright marker; finished arcs stay lit. Notches G1 and G2 are the compliance gates. The three inner nodes are 8.0 Compliance, 1.0 Parties and buyer rules, 9.0 Enterprise services. The hexagons on the outer orbit are the nine partners; each exchange flies as a pulse between a partner and the order (data round, goods square, money diamond, control triangle).
3. **Faults.** The reticle's brackets close on the order, the route ahead breaks up, the frame turns amber (caution) or red (warning) and the partner involved blinks. The order waits while you decide; waiting costs neither days nor money. A fault marked as a notice (the dollar rate) only notifies, and the order flies on.
4. **The copilot.** The decision card states the problem, shows one to three options with what each takes from the margin, marks the copilot's suggestion and says why. The cost is the option's own cost plus recovery: the days it loses, won back at `RECOVERY_PCT_PER_DAY` (0.4% of the order value a day, an assumption, set in `src/sim/data.ts`). The suggestion is the option that takes the least margin. Click an option, press A, B or C, or Enter for the suggestion. With autopilot on it acts after 7 seconds.
5. **Close.** After cash is realised the debrief shows the delivery, the order ledger with the recovery cost with margin computed from the invoice pair, and each call next to what the copilot would have done.

Left alone for 45 seconds on the order form or the debrief, the console flies a demo flight on autopilot at 2×. Any key or touch returns to the order form.

## What the console shows

| Place | Reads |
| --- | --- |
| Top bar | The order's journey from enquiry to cash |
| Left bar | Order confidence; drops while a fault is open |
| Right bar | Margin, percent of order value |
| Order | Order ID, product and market, value, buyer and factory price |
| Schedule | Order day in the ship window (days since delivery after handover), fixed handover day, cash |
| Live feed | The last six exchanges, records and copilot notes |
| Checkpoints | Gate 1, Gate 2, records written, partners reached, sales month lock |
| Production pace | Pieces a day, with the ECO, CRZ, MAX buttons |
| Cost to hold the date | Margin spent on recovery, and the fixed delivery day |
| Copilot strip | What the copilot is watching, recommending or has logged |

## Controls

| Key | Action |
| --- | --- |
| Space / Enter | Take off (order form) · new order (debrief) |
| A, B, C | Choose an option for a fault |
| Enter | Take the copilot suggestion |
| P | Autopilot on or off |
| ↑ ↓ (or W S) | Pace eco, cruise, max. Max costs overtime and raises line defects; the delivery date stays fixed |
| T | Speed 1×, 2×, 4× |
| X | Put a fault on the route ahead |
| Space | Pause or resume |
| R | New order |
| F · M · H | Full screen · sound · controls card |
| Shift+D | Debug badge (fps, stage, day) |

Every control is also a button on the console.

## Configuration

`src/config.ts`: booth line, call to action, idle seconds before the demo flight, demo flight speed, sound default.

URL parameters for rehearsal and tests: `?autostart=1&plan=audit&seed=3&ff=30000&ap=1&sound=0&attract=1`. `plan` is one of `random`, `clean`, `price`, `audit`, `mill`, `qc`, `port`, `docs`, `fx`; `ff` fast-forwards that many milliseconds of flight.

## Performance

The console is SVG and DOM on a fixed 1920 × 1080 stage scaled to the screen, so 4K is as sharp as 1080p. The rotating rings are separate layers the browser turns without repainting. Measured in headless Chrome on Intel integrated graphics: 58–60 fps at both 1920 × 1080 and 3840 × 2160.

## Layout

```
src/
  main.ts              boot, stage fit, input, event wiring, loop
  config.ts            booth settings
  sim/data.ts          markets, products, stages, partners, exchanges, faults and options
  sim/engine.ts        the flight engine: pure, deterministic for a seed, unit-tested
  console/Frame.ts     the fixed chrome: frame, panel outlines, dial faces, layout constants
  console/Reticle.ts   the centre ring: processes, gates, partners, pulses, target lock, fault
  console/Panels.ts    side panels, bars, dials, journey bar, copilot strip, controls
  console/Decision.ts  the decision card
  console/svg.ts       SVG helpers
  ui/Overlays.ts       order form, debrief, controls card
  audio/Sound.ts       synthesised hum and alert chimes
tests/engine.test.ts
tools/finish-dist.mjs  rename the build, deny-list check, single-file check
tools/shots.mjs        offline capture of key moments, console errors, fps
```
