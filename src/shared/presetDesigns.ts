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
  | 'shards' | 'mosaic' | 'hex' | 'fade' | 'dots' | 'linefade' | 'checker' | 'camo' | 'tiger'
  | 'hockey' | 'diagonal' | 'barcode' | 'flames' | 'bolt' | 'circuit' | 'dissolve' | 'stars' | 'topo' | 'houndstooth';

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

/** A band of half-width `half` (one value, or one per point) along a polyline, with mitred corners. */
function ribbon(pts: number[], half: number | number[]): number[] {
  const n = pts.length / 2;
  const left: number[] = [];
  const right: number[] = [];
  const dir = (a: number, b: number) => {
    const dx = pts[2 * b] - pts[2 * a], dy = pts[2 * b + 1] - pts[2 * a + 1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  for (let k = 0; k < n; k++) {
    const hw = typeof half === 'number' ? half : half[k];
    const d1 = k > 0 ? dir(k - 1, k) : dir(k, k + 1);
    const d2 = k < n - 1 ? dir(k, k + 1) : d1;
    let mx = -(d1[1] + d2[1]), my = d1[0] + d2[0];
    const ml = Math.hypot(mx, my) || 1;
    mx /= ml; my /= ml;
    // mitre: longer offset at corners so the band keeps its width, capped for very sharp turns
    const m = Math.min(3 * hw, hw / Math.max(0.3, mx * -d2[1] + my * d2[0]));
    const x = pts[2 * k], y = pts[2 * k + 1];
    left.push(x - mx * m, y - my * m);
    right.push(x + mx * m, y + my * m);
  }
  const out = [...left];
  for (let k = right.length - 2; k >= 0; k -= 2) out.push(right[k], right[k + 1]);
  return out;
}

/** A circle (or ring when `hole` > 0) as a polygon. */
function ring(cx: number, cy: number, r: number, hole = 0): { pts: number[]; holes?: number[][] } {
  const circle = (rad: number) => {
    const out: number[] = [];
    for (let k = 0; k < 28; k++) out.push(cx + rad * Math.cos((k * Math.PI) / 14), cy + rad * Math.sin((k * Math.PI) / 14));
    return out;
  };
  return hole > 0 ? { pts: circle(r), holes: [circle(hole)] } : { pts: circle(r) };
}

/** A stripe that runs along the bottom and sweeps up the right-hand side, with optional pinstripes either side. */
const hockey: Design = (w, h, s) => {
  const pin = s.pin, gap = pin > 0 ? s.pinGap : 0;
  const t = Math.max(1, Math.min(s.width, Math.min(w, h) - 2 * (pin + gap)));
  const R = (s.corner / 100) * Math.min(w, h) * 0.8;
  /** the L-shaped edge `d` px in from the outside */
  const edge = (d: number) => {
    const pts = [0, h - d];
    if (R > d) {
      for (let k = 0; k <= 16; k++) {
        const a = Math.PI / 2 - (k * Math.PI) / 32;
        pts.push(w - R + (R - d) * Math.cos(a), h - R + (R - d) * Math.sin(a));
      }
    } else pts.push(w - d, h - d);
    pts.push(w - d, 0);
    return pts;
  };
  const band = (d0: number, d1: number, c: number): Prim => {
    const a = edge(d0), b = edge(d1);
    const pts = [...a];
    for (let k = b.length - 2; k >= 0; k -= 2) pts.push(b[k], b[k + 1]);
    return poly(pts, { c });
  };
  const out: Prim[] = [];
  if (pin > 0) out.push(band(0, pin, 1));
  out.push(band(pin + gap, pin + gap + t, 0));
  if (pin > 0) out.push(band(pin + 2 * gap + t, 2 * pin + 2 * gap + t, 1));
  return out;
};

/** Even slanted stripes, two colours (hazard stripes) or one. */
const diagonal: Design = (w, h, s) => {
  const sw = Math.max(s.width, w / 4000, 1);
  const off = h * Math.tan((s.slant * Math.PI) / 180);
  const box = rect(0, 0, w, h);
  const out: Prim[] = [];
  if (s.second === 0) out.push(poly(box, { c: 1 }));
  const k0 = Math.floor(-Math.abs(off) / (2 * sw)) - 1;
  const k1 = Math.ceil((w + Math.abs(off)) / (2 * sw)) + 1;
  for (let k = k0; k <= k1; k++) {
    const xc = k * 2 * sw;
    const c = clipConvex([xc + off / 2 - sw / 2, 0, xc + off / 2 + sw / 2, 0, xc - off / 2 + sw / 2, h, xc - off / 2 - sw / 2, h], box);
    if (c.length) out.push(poly(c, { c: 0 }));
  }
  return out;
};

/** Bars of random widths like a barcode, optionally thinning out towards the right. */
const barcode: Design = (w, h, s) => {
  const u = Math.max(s.unit, w / 4000, 1);
  const out: Prim[] = [];
  let x = 0;
  for (let k = 0; x < w && k < MAX_ELEMENTS; k++) {
    const r = rng(hash(s.seed, k, 31));
    const v = [r(), r(), r(), r()];
    const bw = u * (1 + Math.floor(v[0] * 4));
    const gap = u * (1 + Math.floor(v[1] * 3));
    if (v[2] < s.density / 100 && v[3] >= (s.fade / 100) * clamp01(x / w)) out.push(poly(rect(x, 0, bw, h), { c: 0 }));
    x += bw + gap;
  }
  return out;
};

/** Flame tongues licking from the left edge to the right, with smaller inner flames. */
const flames: Design = (w, h, s) => {
  const n = s.count;
  const slot = h / n;
  const curl = (s.curl / 100) * slot * 0.9;
  const N = 40;
  const tongue = (yc: number, len: number, base: number, phase: number) => {
    const upper: number[] = [];
    const lower: number[] = [];
    for (let q = 0; q <= N; q++) {
      const t = q / N;
      const x = t * len;
      // the curl grows towards the tip; the body bulges a little before narrowing to a point
      const y = yc + curl * Math.sin(phase + t * Math.PI * 2) * Math.pow(t, 1.3);
      const hw = base * Math.pow(1 - t, 0.9) * (1 + 0.45 * Math.sin(Math.PI * t));
      upper.push(x, y - hw);
      lower.push(x, y + hw);
    }
    const pts = [-1, upper[1], ...upper];
    for (let q = lower.length - 2; q >= 0; q -= 2) pts.push(lower[q], lower[q + 1]);
    pts.push(-1, lower[1]);
    return pts;
  };
  const shapes = Array.from({ length: n }, (_, i) => {
    const r = rng(hash(s.seed, i, 41));
    return { yc: (i + 0.5) * slot, len: w * (1 - (s.vary / 100) * 0.6 * r()), phase: r() * Math.PI * 2 };
  });
  const out: Prim[] = shapes.map((f) => poly(tongue(f.yc, f.len, slot * 0.75, f.phase), { c: 0 }));
  const inner = s.inner / 100;
  if (inner > 0) for (const f of shapes) out.push(poly(tongue(f.yc, f.len * inner, slot * 0.75 * 0.55, f.phase), { c: 1 }));
  return out;
};

/**
 * A lightning bolt pointing right: slanted bars that overlap at each joint (the ⚡ step),
 * getting thinner and ending in a point.
 */
const bolt: Design = (w, h, s) => {
  const n = s.zigs;
  const seg = w / n;
  const T0 = h * (0.5 + 0.4 * (s.thick / 100));
  const yA = T0 / 2, yB = h - T0 / 2;
  const slope = (yB - yA) / seg;
  const ov = seg * 0.2;
  const T = (x: number) => T0 * (1 - 0.45 * clamp01(x / w));
  const out: Prim[] = [];
  for (let k = 0; k < n; k++) {
    const x0 = k * seg;
    const last = k === n - 1;
    const xa = k > 0 ? x0 - ov : 0;
    const xb = last ? w : x0 + seg + ov;
    const yc = (x: number) => yA + slope * (x - x0);
    const ta = T(xa) / 2, tb = last ? 0 : T(xb) / 2;
    out.push(poly([xa, yc(xa) - ta, xb, yc(xb) - tb, xb, yc(xb) + tb, xa, yc(xa) + ta], { c: 0 }));
  }
  return out;
};

/** Circuit-board tracks: parallel lines with 45° jogs ending in pads; they never cross. */
const circuit: Design = (w, h, s) => {
  const sp = Math.max(s.spacing, Math.sqrt((w * h) / 3000), 4);
  const t = Math.min(s.thick, sp * 0.3);
  const pad = t * 1.5;
  const lines: Prim[] = [];
  const pads: Prim[] = [];
  const addPad = (x: number, y: number) => {
    const r = ring(x, y, pad, s.pads === 0 ? pad * 0.45 : 0);
    pads.push(poly(r.pts, { c: 1 }, r.holes ? { holes: r.holes } : {}));
  };
  for (let j = 0; j * sp < h; j++) {
    const r = rng(hash(s.seed, j, 21));
    const v = [r(), r(), r(), r()];
    if (v[0] > s.density / 100) continue;
    // every track stays between its own line and half a spacing below it, so neighbours never meet
    const y0 = (j + 0.25) * sp;
    const xs = v[1] < 0.35 ? v[2] * w * 0.3 : -t;
    const xe = s.fade > 0 ? w * (1 - (s.fade / 100) * v[3]) : w + t;
    if (xe - xs < sp) continue;
    let x = xs, y = y0;
    const pts = [x, y];
    for (let k = 0; k < 1000; k++) {
      const run = sp * (1.5 + 5 * unit(s.seed, j, k, 22));
      if (x + run + sp / 2 >= xe) { pts.push(xe, y); break; }
      x += run;
      pts.push(x, y);
      y = y === y0 ? y0 + sp / 2 : y0;
      x += sp / 2;
      pts.push(x, y);
    }
    lines.push(poly(ribbon(pts, t / 2), { c: 0 }));
    if (xs > 0) addPad(pts[0], pts[1]);
    if (xe < w) addPad(pts[pts.length - 2], pts[pts.length - 1]);
  }
  return [...lines, ...pads];
};

/** Squares breaking up towards the right, like a picture dissolving into pixels. */
const dissolve: Design = (w, h, s) => {
  const sq = capCell(s.square, w, h);
  const nx = Math.ceil(w / sq), ny = Math.ceil(h / sq);
  const start = s.start / 100;
  const gap = Math.min(s.gap, sq * 0.8);
  const on = (i: number, j: number) => unit(s.seed, i, j, 17) >= clamp01(((i + 0.5) * sq / w - start) / Math.max(1e-6, 1 - start));
  const out: Prim[] = [];
  for (let j = 0; j < ny; j++) {
    if (gap > 0) {
      for (let i = 0; i < nx; i++) if (on(i, j)) out.push(poly(rect(i * sq + gap / 2, j * sq + gap / 2, sq - gap, sq - gap), { c: 0 }));
      continue;
    }
    // touching squares: one rectangle per run, so no hairlines between them
    let run = -1;
    for (let i = 0; i <= nx; i++) {
      const lit = i < nx && on(i, j);
      if (lit && run < 0) run = i;
      if (!lit && run >= 0) {
        out.push(poly(rect(run * sq, j * sq, (i - run) * sq, sq), { c: 0 }));
        run = -1;
      }
    }
  }
  return out;
};

/** Scattered stars that get smaller towards the right. */
const stars: Design = (w, h, s) => {
  const sp = capCell(s.spacing, w, h);
  const jit = s.jitter / 100;
  const n = s.points;
  const inner = n === 5 ? 0.4 : 0.5;
  const out: Prim[] = [];
  for (let j = 0; j * sp < h + sp; j++) {
    for (let i = 0; i * sp < w + sp; i++) {
      const r = rng(hash(s.seed, i, j, 13));
      const v = [r(), r(), r(), r()];
      const cx = (i + 0.5 + (v[0] - 0.5) * jit) * sp;
      const cy = (j + 0.5 + (v[1] - 0.5) * jit) * sp;
      const f = 1 - (s.fade / 100) * clamp01(cx / w);
      const R = (s.size / 2) * f * (1 - 0.4 * jit * v[2]);
      if (R < 1) continue;
      const rot = -Math.PI / 2 + (v[3] - 0.5) * jit;
      const pts: number[] = [];
      for (let k = 0; k < 2 * n; k++) {
        const a = rot + (k * Math.PI) / n;
        const rad = k % 2 ? R * inner : R;
        pts.push(cx + rad * Math.cos(a), cy + rad * Math.sin(a));
      }
      out.push(poly(pts, { c: 0 }));
    }
  }
  return out;
};

/** Contour lines of a smooth random landscape, like a map. */
const topo: Design = (w, h, s) => {
  const scale = s.scale;
  const g = Math.max(scale / 20, Math.sqrt((w * h) / 40000), 2);
  const nx = Math.ceil(w / g) + 1, ny = Math.ceil(h / g) + 1;
  const val = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = (i * g) / scale, y = (j * g) / scale;
    val[j * (nx + 1) + i] = 0.7 * valueNoise(x, y, s.seed) + 0.3 * valueNoise(x / 0.45, y / 0.45, s.seed + 77);
  }
  const t = s.thick;
  const out: Prim[] = [];
  const seg = (x1: number, y1: number, x2: number, y2: number) => {
    if (out.length >= MAX_ELEMENTS) return;
    const dx = x2 - x1, dy = y2 - y1;
    const l = Math.hypot(dx, dy) || 1;
    const ux = (dx / l) * (t / 2), uy = (dy / l) * (t / 2);
    // square ends that overlap the next piece of the same line
    out.push(poly([x1 - ux + uy, y1 - uy - ux, x2 + ux + uy, y2 + uy - ux, x2 + ux - uy, y2 + uy + ux, x1 - ux - uy, y1 - uy + ux], { c: 0 }));
  };
  for (let l = 1; l <= s.lines && out.length < MAX_ELEMENTS; l++) {
    const level = 0.2 + (0.6 * l) / (s.lines + 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v0 = val[j * (nx + 1) + i], v1 = val[j * (nx + 1) + i + 1];
      const v2 = val[(j + 1) * (nx + 1) + i + 1], v3 = val[(j + 1) * (nx + 1) + i];
      const idx = (v0 > level ? 1 : 0) | (v1 > level ? 2 : 0) | (v2 > level ? 4 : 0) | (v3 > level ? 8 : 0);
      if (idx === 0 || idx === 15) continue;
      const x = i * g, y = j * g;
      const lerp = (a: number, b: number) => (level - a) / (b - a);
      const top = [x + g * lerp(v0, v1), y], rightE = [x + g, y + g * lerp(v1, v2)];
      const bottom = [x + g * lerp(v3, v2), y + g], leftE = [x, y + g * lerp(v0, v3)];
      const pairs: Record<number, number[][][]> = {
        1: [[leftE, top]], 2: [[top, rightE]], 3: [[leftE, rightE]], 4: [[rightE, bottom]],
        5: [[leftE, top], [rightE, bottom]], 6: [[top, bottom]], 7: [[leftE, bottom]], 8: [[bottom, leftE]],
        9: [[bottom, top]], 10: [[top, rightE], [bottom, leftE]], 11: [[bottom, rightE]], 12: [[rightE, leftE]],
        13: [[rightE, top]], 14: [[top, leftE]],
      };
      for (const [a, b] of pairs[idx]) seg(a[0], a[1], b[0], b[1]);
    }
  }
  return out;
};

/** The classic houndstooth check: dark squares joined by diagonal teeth. */
const houndstooth: Design = (w, h, s) => {
  const q = capCell(s.size, w, h, MAX_ELEMENTS / 6) / 4;
  const R = 8 * q;
  const out: Prim[] = [];
  if (s.background === 0) out.push(poly(rect(0, 0, w, h), { c: 1 }));
  // a diagonal band a <= u + v <= b (in units of q)
  const band = (a: number, b: number) => [a + 20, -20, b + 20, -20, b - 20, 20, a - 20, 20];
  const unitShapes: number[][] = [rect(0, 0, 4, 4)];
  for (const [a, b] of [[2.5, 4.5], [6.5, 8.5], [10.5, 12.5]]) {
    const c = clipConvex(band(a, b), rect(4, 0, 4, 4));
    if (c.length) unitShapes.push(c);
  }
  for (const [a, b] of [[4.5, 6.5], [8.5, 10.5]]) {
    const c = clipConvex(band(a, b), rect(0, 4, 4, 4));
    if (c.length) unitShapes.push(c);
  }
  for (let tj = 0; tj * R < h; tj++) {
    for (let ti = 0; ti * R < w; ti++) {
      for (const shape of unitShapes) out.push(poly(shape.map((v, k) => (k % 2 ? tj * R : ti * R) + v * q), { c: 0 }));
    }
  }
  return out;
};

export const DESIGNS: Record<DesignId, Design> = {
  stripes, bands, speedlines, waves, chevrons, sawtooth, swoosh, sunburst,
  shards, mosaic, hex, fade, dots, linefade, checker, camo, tiger,
  hockey, diagonal, barcode, flames, bolt, circuit, dissolve, stars, topo, houndstooth,
};
