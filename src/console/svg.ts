/* Small SVG helpers. Angles are in degrees, 0 at twelve o'clock, growing clockwise. */
export const NS = 'http://www.w3.org/2000/svg';

export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  if (parent) parent.appendChild(n);
  return n;
}

export function svgRoot(w: number, h: number, cls: string, vb = `0 0 ${w} ${h}`) {
  const s = el('svg', { class: cls, width: w, height: h, viewBox: vb, 'aria-hidden': 'true' });
  return s;
}

export const pol = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
};

const f = (n: number) => Math.round(n * 100) / 100;

export function arc(r: number, a0: number, a1: number) {
  if (a1 - a0 >= 359.99) a1 = a0 + 359.99;
  const [x0, y0] = pol(r, a0);
  const [x1, y1] = pol(r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${large} 1 ${f(x1)} ${f(y1)}`;
}

/* a ring sector between two radii */
export function sector(r0: number, r1: number, a0: number, a1: number) {
  const [ax, ay] = pol(r1, a0);
  const [bx, by] = pol(r1, a1);
  const [cx, cy] = pol(r0, a1);
  const [dx, dy] = pol(r0, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${f(ax)} ${f(ay)}A${r1} ${r1} 0 ${large} 1 ${f(bx)} ${f(by)}L${f(cx)} ${f(cy)}A${r0} ${r0} 0 ${large} 0 ${f(dx)} ${f(dy)}Z`;
}

/* rectangle with cut corners; c = cut size, corners = which corners are cut (tl tr br bl) */
export function chamfer(x: number, y: number, w: number, h: number, c: number, corners = [1, 1, 1, 1]) {
  const [tl, tr, br, bl] = corners.map((k) => k * c);
  return `M${x + tl} ${y}H${x + w - tr}L${x + w} ${y + tr}V${y + h - br}L${x + w - br} ${y + h}H${x + bl}L${x} ${y + h - bl}V${y + tl}Z`;
}

export function hex(r: number) {
  const p: string[] = [];
  for (let i = 0; i < 6; i++) { const [x, y] = pol(r, 30 + i * 60); p.push(`${f(x)},${f(y)}`); }
  return p.join(' ');
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
