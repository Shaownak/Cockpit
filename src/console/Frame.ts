/* The console's fixed chrome: outer frame, panel outlines, dial faces, side bar housings.
   Drawn once into one SVG; nothing in it changes after boot except the alert tint. */
import { arc, chamfer, el, pol, svgRoot } from './svg';

export const W = 1920, H = 1080;
export const CX = 960, CY = 490;

export interface Box { x: number; y: number; w: number; h: number }
export const P: Record<'order' | 'feed' | 'pace' | 'sched' | 'status' | 'slack' | 'copilot' | 'controls', Box> = {
  order: { x: 130, y: 112, w: 430, h: 196 },
  feed: { x: 130, y: 332, w: 430, h: 290 },
  pace: { x: 130, y: 646, w: 430, h: 300 },
  sched: { x: 1360, y: 112, w: 430, h: 196 },
  status: { x: 1360, y: 332, w: 430, h: 290 },
  slack: { x: 1360, y: 646, w: 430, h: 300 },
  copilot: { x: 612, y: 890, w: 696, h: 74 },
  controls: { x: 596, y: 984, w: 728, h: 54 },
};
/* dial centres inside the two lower panels */
export const DIAL_R = 96;
export const dialCentre = (b: Box): [number, number] => [b.x + b.w / 2, b.y + 156];
export const BAR = { left: { x: 60, y: 362, w: 32, h: 348 }, right: { x: 1828, y: 362, w: 32, h: 348 } };

const OUTER = 'M24 330V78L78 24H560L586 50H1334L1360 24H1842L1896 78V330L1876 350V730L1896 750V976L1842 1030H1360L1334 1056H586L560 1030H78L24 976V750L44 730V350Z';

export function buildFrame(host: HTMLElement) {
  const s = svgRoot(W, H, 'frame');
  host.appendChild(s);
  const defs = el('defs', {}, s);
  const glow = el('filter', { id: 'fglow', x: '-10%', y: '-10%', width: '120%', height: '120%' }, defs);
  el('feGaussianBlur', { stdDeviation: 4, result: 'b' }, glow);
  const m = el('feMerge', {}, glow);
  el('feMergeNode', { in: 'b' }, m);
  el('feMergeNode', { in: 'SourceGraphic' }, m);
  const rg = el('radialGradient', { id: 'core', cx: '50%', cy: '50%', r: '50%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#0b3552', 'stop-opacity': '.55' }, rg);
  el('stop', { offset: '.6', 'stop-color': '#061a2c', 'stop-opacity': '.35' }, rg);
  el('stop', { offset: '1', 'stop-color': '#01050b', 'stop-opacity': '0' }, rg);
  const pf = el('linearGradient', { id: 'pfill', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
  el('stop', { offset: '0', 'stop-color': '#062038', 'stop-opacity': '.72' }, pf);
  el('stop', { offset: '1', 'stop-color': '#020a14', 'stop-opacity': '.6' }, pf);
  const hexp = el('pattern', { id: 'hexp', width: 42, height: 72.75, patternUnits: 'userSpaceOnUse', patternTransform: 'scale(.9)' }, defs);
  el('path', { d: 'M21 0L42 12.12V36.37L21 48.5L0 36.37V12.12Z M21 48.5V72.75', fill: 'none', stroke: '#0e3a5c', 'stroke-width': 1 }, hexp);

  // backdrop: hex grid fading out from the centre, and the glow behind the reticle
  const mask = el('radialGradient', { id: 'hexfade', cx: '50%', cy: '46%', r: '55%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#fff', 'stop-opacity': '.55' }, mask);
  el('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' }, mask);
  const mk = el('mask', { id: 'hexmask' }, defs);
  el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#hexfade)' }, mk);
  el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#hexp)', mask: 'url(#hexmask)', opacity: '.5' }, s);
  el('circle', { cx: CX, cy: CY, r: 470, fill: 'url(#core)' }, s);

  // outer frame: a soft glow under a crisp line
  const g = el('g', { class: 'fr-main' }, s);
  el('path', { d: OUTER, class: 'fr-glow', filter: 'url(#fglow)' }, g);
  el('path', { d: OUTER, class: 'fr-line' }, g);
  // heavy brackets at the four corners
  for (const d of [
    'M24 236V78L78 24H330', 'M1896 236V78L1842 24H1590',
    'M24 852V976L78 1030H330', 'M1896 852V976L1842 1030H1590',
    'M586 50H700', 'M1334 50H1220', 'M586 1056H700', 'M1334 1056H1220',
  ]) el('path', { d, class: 'fr-heavy' }, g);
  // the notches on each side
  for (const d of ['M44 350V410', 'M44 670V730', 'M1876 350V410', 'M1876 670V730']) el('path', { d, class: 'fr-heavy thin' }, g);

  // inner rails that run between the panels and the reticle
  const r = el('g', { class: 'fr-rail' }, s);
  for (const d of [
    'M600 96H760', 'M1320 96H1160', 'M600 96V128', 'M1320 96V128',
    'M600 972H1320',
    'M570 490H598', 'M1322 490H1350',
  ]) el('path', { d }, r);
  // small square clusters, the console's punctuation
  const dots = el('g', { class: 'fr-dots' }, s);
  const cluster = (x: number, y: number, n: number, dir = 1) => {
    for (let i = 0; i < n; i++) el('rect', { x: x + i * 12 * dir, y, width: 7, height: 7, opacity: i === 0 ? 1 : 0.55 }, dots);
  };
  cluster(610, 34, 3); cluster(1303, 34, 3, -1);
  cluster(130, 958, 4); cluster(1783, 958, 4, -1);
  cluster(83, 300, 2); cluster(1830, 300, 2);

  // panels
  const pg = el('g', { class: 'fr-panels' }, s);
  const panel = (b: Box, side: 'l' | 'r' | 'c') => {
    const corners = side === 'l' ? [1, 0, 1, 0] : side === 'r' ? [0, 1, 0, 1] : [1, 1, 1, 1];
    el('path', { d: chamfer(b.x, b.y, b.w, b.h, 18, corners), class: 'pn' }, pg);
    // a bright tab on the top edge and a short underline below the title
    const tx = side === 'r' ? b.x + b.w - 96 : b.x + 22;
    el('path', { d: `M${tx} ${b.y}h74`, class: 'pn-tab' }, pg);
    el('path', { d: `M${b.x + 22} ${b.y + 44}H${b.x + b.w - 22}`, class: 'pn-rule' }, pg);
  };
  panel(P.order, 'l'); panel(P.feed, 'l'); panel(P.pace, 'l');
  panel(P.sched, 'r'); panel(P.status, 'r'); panel(P.slack, 'r');
  el('path', { d: chamfer(P.copilot.x, P.copilot.y, P.copilot.w, P.copilot.h, 16), class: 'pn' }, pg);

  // dial faces
  for (const b of [P.pace, P.slack]) {
    const [cx, cy] = dialCentre(b);
    const d = el('g', { transform: `translate(${cx} ${cy})`, class: 'dial-face' }, s);
    el('path', { d: arc(DIAL_R + 20, -132, 132), class: 'df-ring' }, d);
    el('path', { d: arc(DIAL_R - 24, -120, 120), class: 'df-ring thin' }, d);
    for (let i = 0; i <= 48; i++) {
      const a = -120 + i * 5;
      const long = i % 6 === 0;
      const [x0, y0] = pol(DIAL_R + 6, a);
      const [x1, y1] = pol(DIAL_R + (long ? 16 : 11), a);
      el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: long ? 'df-tick long' : 'df-tick' }, d);
    }
  }

  // side bar housings
  for (const b of [BAR.left, BAR.right]) {
    el('path', { d: chamfer(b.x - 6, b.y - 8, b.w + 12, b.h + 16, 8), class: 'bar-house' }, s);
  }
  return s;
}
