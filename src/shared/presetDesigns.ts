/**
 * The drawings behind the preset pieces. Each design turns a box size and settings into simple
 * primitives in the box's own coordinates. Sizes in px are absolute: a wider box gets more
 * hexagons/dots/teeth, not wider ones. Randomness is seeded per grid cell, so stretching a piece
 * keeps what was already there.
 */

/** Colour slot `c`, optionally mixed towards slot `c2` by `mix` (0..1). */
export interface Paint { c: number; c2?: number; mix?: number; alpha?: number }
export type Prim =
  /** a filled polygon (x,y pairs), optional holes; `seal` hides hairline gaps between neighbours */
  | ({ kind: 'poly'; pts: number[]; holes?: number[][]; seal?: boolean } & Paint)
  | ({ kind: 'circle'; x: number; y: number; r: number } & Paint)
  /** the whole box: colour `c` up to x0, fading to `c2` (or see-through when null) at x1 */
  | { kind: 'fade'; x0: number; x1: number; c: number; c2: number | null };

export type DesignId =
  | 'stripes' | 'bands' | 'speedlines' | 'waves' | 'chevrons' | 'sawtooth' | 'swoosh' | 'sunburst'
  | 'shards' | 'mosaic' | 'hex' | 'fade' | 'dots' | 'linefade' | 'checker' | 'camo' | 'tiger';

type Design = (w: number, h: number, s: Record<string, number>) => Prim[];

/** Upper bound on repeated elements in one piece (keeps huge boxes with tiny cells drawable). */
export const MAX_ELEMENTS = 15000;

// ---------- geometry helpers

/** Signed area (positive = clockwise on screen, where y points down). */
export function polyArea(p: number[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return a / 2;
}

function oriented(p: number[], positive = true): number[] {
  if (polyArea(p) >= 0 === positive) return p;
  const out: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}

export const rect = (x: number, y: number, w: number, h: number): number[] => [x, y, x + w, y, x + w, y + h, x, y + h];

/** A polygon clipped by a convex polygon (Sutherland-Hodgman); empty when nothing is left. */
export function clipConvex(subject: number[], clip: number[]): number[] {
  const c = oriented(clip, true);
  let out = subject;
  for (let i = 0; i < c.length && out.length >= 6; i += 2) {
    const ax = c[i], ay = c[i + 1];
    const bx = c[(i + 2) % c.length], by = c[(i + 3) % c.length];
    const side = (x: number, y: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k += 2) {
      const px = input[k], py = input[k + 1];
      const qx = input[(k + 2) % input.length], qy = input[(k + 3) % input.length];
      const dp = side(px, py), dq = side(qx, qy);
      if (dp >= 0) out.push(px, py);
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq);
        out.push(px + t * (qx - px), py + t * (qy - py));
      }
    }
  }
  return out.length >= 6 ? out : [];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Grid cell size so a box never holds more than `max` cells. */
const capCell = (cell: number, w: number, h: number, max = MAX_ELEMENTS) => Math.max(cell, Math.sqrt((w * h) / max), 1);

// ---------- deterministic randomness

export function hash(...vals: number[]): number {
  let h = 2166136261;
  for (const v of vals) {
    h = Math.imul(h ^ (v | 0), 16777619);
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const unit = (...vals: number[]) => hash(...vals) / 4294967296;

/** Smooth 2D value noise in 0..1 on an integer lattice. */
function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(x - xi), fy = smooth(y - yi);
  const a = unit(seed, xi, yi), b = unit(seed, xi + 1, yi), c = unit(seed, xi, yi + 1), d = unit(seed, xi + 1, yi + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

function noise1(seed: number, k: number, x: number): number {
  const xi = Math.floor(x);
  const f = smooth(x - xi);
  return unit(seed, k, xi) * (1 - f) + unit(seed, k, xi + 1) * f;
}

// ---------- primitives

const poly = (pts: number[], paint: Paint, extra: { holes?: number[][]; seal?: boolean } = {}): Prim => ({
  kind: 'poly',
  pts: oriented(pts, true),
  ...(extra.holes ? { holes: extra.holes.map((h) => oriented(h, false)) } : {}),
  ...(extra.seal ? { seal: true } : {}),
  ...paint,
});

/** Flat-topped hexagon. */
function hexagon(cx: number, cy: number, r: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < 6; k++) out.push(cx + r * Math.cos((k * Math.PI) / 3), cy + r * Math.sin((k * Math.PI) / 3));
  return out;
}

// ---------- designs

/** Parallel stripes with optional pinstripes; the whole set ends square, slanted or pointed. */
const stripes: Design = (w, h, s) => {
  const n = s.count;
  const gapF = s.gap / 100;
  let pin = s.pin, pinGap = s.pinGap;
  let block = pin > 0 ? pin + pinGap : 0;
  let stripe = (h - 2 * n * block) / (n + (n - 1) * gapF);
  if (stripe < 1) {
    // no room for pinstripes: drop them rather than draw nothing
    pin = 0; pinGap = 0; block = 0;
    stripe = h / (n + (n - 1) * gapF);
  }
  let env = rect(0, 0, w, h);
  if (s.ends === 1) {
    const sl = Math.min(h * 0.6, w * 0.3);
    env = [sl, 0, w, 0, w - sl, h, 0, h];
  } else if (s.ends === 2) {
    const tip = Math.min(h * 0.5, w * 0.4);
    env = [0, 0, w - tip, 0, w, h / 2, w - tip, h, 0, h];
  }
  const out: Prim[] = [];
  const add = (y: number, t: number, c: number) => {
    const p = clipConvex(rect(-1, y, w + 2, t), env);
    if (p.length) out.push(poly(p, { c }));
  };
  let y = 0;
  for (let i = 0; i < n; i++) {
    if (block) { add(y, pin, 1); y += block; }
    add(y, stripe, 0);
    y += stripe;
    if (block) { y += pinGap; add(y, pin, 1); y += pin; }
    y += gapF * stripe;
  }
  return out;
};

/** Two or three touching bands in different colours with slanted ends. */
const bands: Design = (w, h, s) => {
  const n = s.count;
  const g = Math.min(s.gap, h / (n * 2));
  const bh = Math.max(1, (h - (n - 1) * g) / n);
  const off = Math.min(w * 0.45, h * Math.tan((s.slant * Math.PI) / 180));
  const env = [off, 0, w, 0, w - off, h, 0, h];
  const out: Prim[] = [];
  for (let i = 0; i < n; i++) {
    const p = clipConvex(rect(-1, i * (bh + g), w + 2, bh), env);
    if (p.length) out.push(poly(p, { c: i }));
  }
  return out;
};

/** Lines of different lengths, flush at the right, with pointed tails to the left. */
const speedlines: Design = (w, h, s) => {
  const n = s.count;
  const pitch = h / n;
  const t = Math.min(s.thick, pitch);
  const out: Prim[] = [];
  for (let i = 0; i < n; i++) {
    const r = rng(hash(s.seed, i, 1));
    const len = w * (1 - (s.vary / 100) * 0.85 * r());
    const x0 = w - len;
    const yc = (i + 0.5) * pitch;
    const tail = len * (s.taper / 100) * 0.95;
    const pts = tail > 0
      ? [x0, yc, x0 + tail, yc - t / 2, w, yc - t / 2, w, yc + t / 2, x0 + tail, yc + t / 2]
      : rect(x0, yc - t / 2, len, t);
    out.push(poly(pts, { c: 0 }));
  }
  return out;
};

/** Parallel sine waves; every second line can have its own colour. */
const waves: Design = (w, h, s) => {
  const n = s.count;
  const t = Math.min(s.thick, h / n);
  const pMin = t * 1.8;
  const aMax = Math.max(0, (h - t - (n - 1) * pMin) / 2);
  const a = (s.height / 100) * aMax;
  const pitch = n > 1 ? (h - t - 2 * a) / (n - 1) : 0;
  const y0 = n > 1 ? a + t / 2 : h / 2;
  const L = s.length;
  const steps = Math.min(2000, Math.max(8, Math.ceil(((w + 2 * t) / L) * 32)));
  const out: Prim[] = [];
  for (let i = 0; i < n; i++) {
    const yc = y0 + i * pitch;
    const upper: number[] = [];
    const lower: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const x = -t + ((w + 2 * t) * k) / steps;
      const ph = (2 * Math.PI * x) / L;
      const y = yc + a * Math.sin(ph);
      const d = ((a * 2 * Math.PI) / L) * Math.cos(ph);
      const len = Math.hypot(d, 1);
      const nx = -d / len, ny = 1 / len;
      upper.push(x - (nx * t) / 2, y - (ny * t) / 2);
      lower.push(x + (nx * t) / 2, y + (ny * t) / 2);
    }
    const pts = [...upper];
    for (let k = lower.length - 2; k >= 0; k -= 2) pts.push(lower[k], lower[k + 1]);
    out.push(poly(pts, { c: i % 2 }));
  }
  return out;
};

/** A row of chevrons pointing right; the fade makes the trailing ones see-through. */
const chevrons: Design = (w, h, s) => {
  const n = s.count;
  const thick = s.thick / 100;
  const d = Math.min((s.point / 100) * h * 0.9, w * 0.6);
  const p = (w - d) / (n - 1 + thick);
  const t = thick * p;
  const out: Prim[] = [];
  for (let i = 0; i < n; i++) {
    const x = i * p;
    const alpha = n > 1 ? 1 - (s.fade / 100) * 0.9 * (1 - i / (n - 1)) : 1;
    out.push(poly([x, 0, x + t, 0, x + t + d, h / 2, x + t, h, x, h, x + d, h / 2], { c: 0, ...(alpha < 1 ? { alpha } : {}) }));
  }
  return out;
};

/** A solid band whose top edge is cut into teeth of a fixed width. */
const sawtooth: Design = (w, h, s) => {
  const tw = Math.max(s.tooth, w / 2000);
  const valley = (h * s.depth) / 100;
  const n = Math.ceil(w / tw);
  const pts = [0, valley];
  for (let k = 0; k < n; k++) {
    const x0 = k * tw;
    if (s.style === 1) pts.push(x0 + tw, 0, x0 + tw, valley);
    else if (s.style === 2) pts.push(x0, 0, x0 + tw / 2, 0, x0 + tw / 2, valley, x0 + tw, valley);
    else pts.push(x0 + tw / 2, 0, x0 + tw, valley);
  }
  pts.push(n * tw, h, 0, h);
  return [poly(pts, { c: 0 })];
};

/** A curved blade, thin at both ends, with an optional thin accent line underneath. */
const swoosh: Design = (w, h, s) => {
  const acc = s.accent > 0 ? s.accentGap + s.accent : 0;
  const room = Math.max(1, h - acc);
  const T = (s.thick / 100) * room;
  const curve = s.curve / 100;
  const N = 96;
  const yAt = (t: number) => {
    if (s.shape === 1) return room / 2 + (curve * Math.max(0, room - T) * Math.cos(Math.PI * t)) / 2;
    const yEnd = room - T / 2;
    return yEnd - curve * Math.max(0, yEnd - T / 2) * Math.sin(Math.PI * t);
  };
  const half = (t: number) => (T / 2) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 1.4))), 0.8);
  const blade: number[][] = [[], []];
  const line: number[][] = [[], []];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const x = w * t, y = yAt(t);
    const e = 1e-3;
    const slope = (yAt(Math.min(1, t + e)) - yAt(Math.max(0, t - e))) / (w * (Math.min(1, t + e) - Math.max(0, t - e)));
    const len = Math.hypot(slope, 1);
    const nx = -slope / len, ny = 1 / len;
    const hw = half(t);
    blade[0].push(x - nx * hw, y - ny * hw);
    blade[1].push(x + nx * hw, y + ny * hw);
    if (acc) {
      const q = Math.min(1, 3 * Math.sin(Math.PI * t));
      const inner = hw + s.accentGap * q;
      const outer = inner + s.accent * q;
      line[0].push(x + nx * inner, y + ny * inner);
      line[1].push(x + nx * outer, y + ny * outer);
    }
  }
  const join = ([a, b]: number[][]) => {
    const pts = [...a];
    for (let k = b.length - 2; k >= 0; k -= 2) pts.push(b[k], b[k + 1]);
    return pts;
  };
  const out = [poly(join(blade), { c: 0 })];
  if (acc) out.push(poly(join(line), { c: 1 }));
  return out;
};

/** Rays spread over the visible part of a circle around the left edge, the middle or the bottom-left corner. */
const sunburst: Design = (w, h, s) => {
  const n = s.rays;
  const R = Math.hypot(w, h) * 1.2;
  const [cx, cy, start, span] = s.centre === 1 ? [w / 2, h / 2, 0, 2 * Math.PI] : s.centre === 2 ? [0, h, -Math.PI / 2, Math.PI / 2] : [0, h / 2, -Math.PI / 2, Math.PI];
  const r0 = (s.inner / 100) * Math.min(w, h) * 0.5;
  const step = span / n;
  const half = (step * s.width) / 200;
  const box = rect(0, 0, w, h);
  const out: Prim[] = [];
  for (let i = 0; i < n; i++) {
    const a = start + (i + 0.5) * step;
    const p = (r: number, ang: number) => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
    const pts = r0 > 0
      ? [...p(r0, a - half), ...p(R, a - half), ...p(R, a + half), ...p(r0, a + half)]
      : [cx, cy, ...p(R, a - half), ...p(R, a + half)];
    const c = clipConvex(oriented(pts), box);
    if (c.length) out.push(poly(c, { c: 0 }));
  }
  return out;
};

/** Splinters pointing along the piece, thinning out towards the right. */
const shards: Design = (w, h, s) => {
  const size = s.size;
  const cell = capCell(size * 0.5, w, h, 4000);
  const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell);
  const out: Prim[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const r = rng(hash(s.seed, i, j, 2));
      const v = Array.from({ length: 10 }, r);
      const cx = (i + v[0]) * cell, cy = (j + v[1]) * cell;
      const f = 1 - (s.fade / 100) * clamp01(cx / w);
      if (v[2] > (s.density / 100) * Math.sqrt(f)) continue;
      const L = size * (0.6 + 0.9 * v[3]) * (0.35 + 0.65 * f);
      const W = L * (0.14 + 0.26 * v[4]);
      const a = (v[5] - 0.5) * 0.9;
      const local = [L / 2, 0, -L * (0.15 + 0.25 * v[6]), -W / 2, -L / 2, (v[7] - 0.5) * W * 0.6, -L * (0.05 + 0.3 * v[8]), W / 2];
      const pts: number[] = [];
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < local.length; k += 2) pts.push(cx + local[k] * ca - local[k + 1] * sa, cy + local[k] * sa + local[k + 1] * ca);
      out.push(poly(pts, { c: v[9] < s.mix / 100 ? 1 : 0 }));
    }
  }
  return out;
};

/** Jittered triangles shading from the first colour (left) to the second (right). */
const mosaic: Design = (w, h, s) => {
  const cell = capCell(s.cell, w, h, MAX_ELEMENTS / 2);
  const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell);
  const vertex = (i: number, j: number): [number, number] => {
    const r = rng(hash(s.seed, i, j, 7));
    const jx = (r() - 0.5) * 0.7 * cell, jy = (r() - 0.5) * 0.7 * cell;
    return [i * cell + (i === 0 ? 0 : jx), j * cell + (j === 0 ? 0 : jy)];
  };
  const variety = s.variety / 100;
  const out: Prim[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
      const tris = hash(s.seed, i, j, 3) & 1 ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]];
      tris.forEach((tri, k) => {
        const r = rng(hash(s.seed, i, j, 4 + k));
        const gx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
        const mix = clamp01((1 - variety) * (gx / w) + variety * r());
        if (r() < (s.fade / 100) * clamp01(gx / w)) return;
        out.push(poly(tri.flat(), { c: 0, c2: 1, mix }, { seal: true }));
      });
    }
  }
  return out;
};

/** Flat-topped hexagons (filled, or just the lines between them) that shrink/thin towards the right. */
const hex: Design = (w, h, s) => {
  const R = Math.max(s.size / 2, Math.sqrt((w * h) / (2.6 * MAX_ELEMENTS)), 1);
  const colStep = 1.5 * R, rowStep = Math.sqrt(3) * R;
  const apFull = rowStep / 2;
  const g = Math.min(s.gap, apFull * 1.9);
  const fade = s.fade / 100;
  const out: Prim[] = [];
  const cols = Math.ceil(w / colStep) + 1;
  const rows = Math.ceil(h / rowStep) + 1;
  for (let c = 0; c <= cols; c++) {
    for (let r = -1; r <= rows; r++) {
      const cx = c * colStep;
      const cy = r * rowStep + (c % 2 ? rowStep / 2 : 0);
      const f = 1 - fade * clamp01(cx / w);
      if (s.style === 1) {
        const th = (g / 2) * f;
        if (th < 0.25) continue;
        out.push(poly(hexagon(cx, cy, R), { c: 0 }, { holes: [hexagon(cx, cy, ((apFull - th) * 2) / Math.sqrt(3))] }));
      } else {
        const ap = (apFull - g / 2) * f;
        if (ap < 0.5) continue;
        out.push(poly(hexagon(cx, cy, (ap * 2) / Math.sqrt(3)), { c: 0 }));
      }
    }
  }
  return out;
};

const fade: Design = (w, _h, s) => {
  let x0 = (Math.min(s.start, s.end) / 100) * w;
  let x1 = (Math.max(s.start, s.end) / 100) * w;
  if (x1 - x0 < 1) { x0 = Math.max(0, x0 - 0.5); x1 = x0 + 1; }
  return [{ kind: 'fade', x0, x1, c: 0, c2: s.ends === 1 ? 1 : null }];
};

/** Halftone dots that get smaller towards the right. */
const dots: Design = (w, h, s) => {
  const sp = capCell(s.spacing, w, h);
  const maxD = (sp * s.dot) / 100;
  const start = s.start / 100;
  const out: Prim[] = [];
  const rows = Math.ceil(h / sp);
  for (let j = 0; j <= rows; j++) {
    const cy = (j + 0.5) * sp;
    const shift = s.grid === 0 && j % 2 ? sp / 2 : 0;
    for (let i = -1; i <= Math.ceil(w / sp); i++) {
      const cx = (i + 0.5) * sp + shift;
      if (cx < -sp / 2 || cx > w + sp / 2) continue;
      const u = clamp01((cx / w - start) / Math.max(1e-6, 1 - start));
      const d = maxD * (1 - u);
      if (d < 0.5) continue;
      out.push(s.shape === 1 ? poly(rect(cx - d / 2, cy - d / 2, d, d), { c: 0 }) : { kind: 'circle', x: cx, y: cy, r: d / 2, c: 0 });
    }
  }
  return out;
};

/** Evenly spaced (optionally slanted) bars that get thinner towards the right. */
const linefade: Design = (w, h, s) => {
  const sp = Math.max(s.spacing, w / 4000, 1);
  const off = h * Math.tan((s.slant * Math.PI) / 180);
  const start = s.start / 100;
  const box = rect(0, 0, w, h);
  const out: Prim[] = [];
  const k0 = Math.floor(-Math.abs(off) / sp) - 1;
  const k1 = Math.ceil((w + Math.abs(off)) / sp) + 1;
  for (let k = k0; k <= k1; k++) {
    const xc = k * sp;
    const u = clamp01((xc / w - start) / Math.max(1e-6, 1 - start));
    const bw = sp * (s.thick / 100) * (1 - u);
    if (bw < 0.5) continue;
    const pts = [xc + off / 2 - bw / 2, 0, xc + off / 2 + bw / 2, 0, xc - off / 2 + bw / 2, h, xc - off / 2 - bw / 2, h];
    const c = clipConvex(pts, box);
    if (c.length) out.push(poly(c, { c: 0 }));
  }
  return out;
};

/** Chequered squares in two colours (or one), optionally shrinking towards the right. */
const checker: Design = (w, h, s) => {
  const sq = capCell(s.square, w, h);
  const nx = Math.ceil(w / sq), ny = Math.ceil(h / sq);
  const fd = s.fade / 100;
  const both = s.squares === 0;
  const out: Prim[] = [];
  if (both && fd === 0) {
    // second colour underneath, first colour on top: no hairlines between neighbouring squares
    out.push(poly(rect(0, 0, w, h), { c: 1 }));
    for (let j = 0; j < ny; j++) for (let i = (j % 2); i < nx; i += 2) out.push(poly(rect(i * sq, j * sq, sq, sq), { c: 0 }));
    return out;
  }
  for (const colour of both ? [0, 1] : [0]) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if ((i + j) % 2 !== colour) continue;
        const f = 1 - fd * clamp01(((i + 0.5) * sq) / w);
        const d = sq * f;
        if (d < 0.5) continue;
        const o = (sq - d) / 2;
        out.push(poly(rect(i * sq + o, j * sq + o, d, d), { c: colour }));
      }
    }
  }
  return out;
};

/** Pixel camouflage: three nested colour areas from smooth noise. */
const camo: Design = (w, h, s) => {
  const px = capCell(s.pixel, w, h);
  const nx = Math.ceil(w / px), ny = Math.ceil(h / px);
  const blob = s.blob;
  const fd = s.fade / 100;
  // two sizes of blobs plus a little per-pixel jitter for the ragged "digital" edges
  const noise = (i: number, j: number) =>
    0.55 * valueNoise(i / blob, j / blob, s.seed) + 0.35 * valueNoise(i / (blob * 0.4), j / (blob * 0.4), s.seed + 101) + 0.12 * (unit(s.seed, i, j, 9) - 0.5);
  const present = (i: number, j: number) => fd === 0 || unit(s.seed, i, j, 5) >= fd * clamp01(((i + 0.5) * px) / w);
  // roughly a third of the area each
  const levels = [0, 0.38, 0.515];
  const values: number[] = new Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values[j * nx + i] = present(i, j) ? noise(i, j) : -1;
  const out: Prim[] = [];
  levels.forEach((level, c) => {
    if (c === 0 && fd === 0) {
      out.push(poly(rect(0, 0, w, h), { c: 0 }));
      return;
    }
    // each colour area is a set of row runs; lighter areas sit on top of darker ones
    for (let j = 0; j < ny; j++) {
      let run = -1;
      for (let i = 0; i <= nx; i++) {
        const on = i < nx && values[j * nx + i] >= level;
        if (on && run < 0) run = i;
        if (!on && run >= 0) {
          out.push(poly(rect(run * px, j * px, (i - run) * px, px), { c }));
          run = -1;
        }
      }
    }
  });
  return out;
};

/** Organic wedges reaching in from the top and bottom edges. */
const tiger: Design = (w, h, s) => {
  const sp = Math.max(s.spacing, w / 2000, 1);
  const th = s.thick / 100;
  const wob = s.wobble / 100;
  const out: Prim[] = [];
  const wedge = (k: number, branch: number, fromTop: boolean, len: number, x0: number, lean: number, base: number) => {
    const N = 20;
    const left: number[] = [];
    const right: number[] = [];
    for (let q = 0; q <= N; q++) {
      const u = q / N;
      const y = fromTop ? u * len : h - u * len;
      const cx = x0 + lean * u + wob * sp * 0.7 * (noise1(s.seed + branch, k, u * 3) - 0.5);
      const hw = (base / 2) * Math.pow(1 - u, 0.7);
      left.push(cx - hw, y);
      right.push(cx + hw, y);
    }
    const pts = [...left];
    for (let q = right.length - 2; q >= 0; q -= 2) pts.push(right[q], right[q + 1]);
    out.push(poly(pts, { c: 0 }));
  };
  for (let k = -1; k <= Math.ceil(w / sp) + 1; k++) {
    const r = rng(hash(s.seed, k, 11));
    const v = Array.from({ length: 8 }, r);
    const fromTop = v[0] < 0.5;
    const x0 = (k + 0.5) * sp + (v[1] - 0.5) * sp * 0.5;
    const base = sp * th * (0.7 + 0.6 * v[2]);
    wedge(k, 0, fromTop, h * (0.55 + 0.7 * v[3]), x0, (v[4] - 0.5) * sp * 0.8, base);
    if (v[5] < 0.4) wedge(k, 1, !fromTop, h * (0.25 + 0.3 * v[6]), x0 + (v[7] - 0.5) * sp * 0.4, (v[4] - 0.5) * sp * 0.5, base * 0.75);
  }
  return out;
};

export const DESIGNS: Record<DesignId, Design> = {
  stripes, bands, speedlines, waves, chevrons, sawtooth, swoosh, sunburst,
  shards, mosaic, hex, fade, dots, linefade, checker, camo, tiger,
};
