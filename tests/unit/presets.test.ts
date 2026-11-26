import { describe, expect, it } from 'vitest';
import { PRESET_GROUPS, PRESETS, presetColours, presetDef, presetDefaults, presetPrims, presetSettings, type Prim } from '../../src/shared/presets';
import { clipConvex, MAX_ELEMENTS, polyArea, rect } from '../../src/shared/presetDesigns';

const defaults = (id: string) => presetDefaults(presetDef(id)!, 4096);
const polys = (prims: Prim[]) => prims.filter((p): p is Extract<Prim, { kind: 'poly' }> => p.kind === 'poly');
const widthOf = (pts: number[]) => {
  const xs = pts.filter((_, i) => i % 2 === 0);
  return Math.max(...xs) - Math.min(...xs);
};
const heightOf = (pts: number[]) => {
  const ys = pts.filter((_, i) => i % 2 === 1);
  return Math.max(...ys) - Math.min(...ys);
};

describe('preset catalogue', () => {
  it('has unique ids, known groups and sane settings', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      expect(PRESET_GROUPS).toContain(p.group);
      expect(p.colours.length).toBeGreaterThan(0);
      for (const c of p.colours) expect(c.default).toMatch(/^#[0-9a-f]{6}$/i);
      for (const s of p.settings) {
        if (s.type === 'number') expect(s.default).toBeGreaterThanOrEqual(s.min), expect(s.default).toBeLessThanOrEqual(s.max);
        if (s.type === 'choice') expect(s.default).toBeLessThan(s.options.length);
      }
    }
    for (const g of PRESET_GROUPS) expect(PRESETS.some((p) => p.group === g)).toBe(true);
  });

  it('labels its colours and settings uniquely (they name the controls)', () => {
    for (const p of PRESETS) {
      const labels = [...p.colours.map((c) => c.label), ...p.settings.map((s) => s.label)];
      expect(new Set(labels).size, p.id).toBe(labels.length);
    }
  });

  it('every piece draws something with its defaults, using only its own colour slots', () => {
    for (const p of PRESETS) {
      const d = defaults(p.id);
      const prims = presetPrims(p.id, d.width, d.height, d.settings);
      expect(prims.length, p.id).toBeGreaterThan(0);
      for (const q of prims) {
        expect(q.c, p.id).toBeLessThan(p.colours.length);
        if (q.kind !== 'fade' && q.c2 !== undefined) expect(q.c2).toBeLessThan(p.colours.length);
        if (q.kind === 'poly') {
          expect(q.pts.every(Number.isFinite), p.id).toBe(true);
          expect(polyArea(q.pts), p.id).toBeGreaterThanOrEqual(0);
          for (const hole of q.holes ?? []) expect(polyArea(hole)).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  it('is deterministic', () => {
    for (const p of PRESETS) {
      const d = defaults(p.id);
      expect(presetPrims(p.id, d.width, d.height, d.settings)).toEqual(presetPrims(p.id, d.width, d.height, d.settings));
    }
  });

  it('draws nothing for an unknown piece or an empty box', () => {
    expect(presetPrims('no-such-piece', 100, 100)).toEqual([]);
    expect(presetPrims('racing-stripes', 0, 100)).toEqual([]);
  });

  it('scales px sizes and the box with the template', () => {
    const big = defaults('hexagon-fade');
    const small = presetDefaults(presetDef('hexagon-fade')!, 1024);
    expect(small.width).toBe(Math.round(big.width / 4));
    expect(small.settings.size).toBe(Math.round(big.settings.size / 4));
    expect(small.settings.fade).toBe(big.settings.fade);
  });
});

describe('preset settings', () => {
  const def = presetDef('racing-stripes')!;
  it('fills in missing values and clamps out-of-range ones', () => {
    const s = presetSettings(def, { count: 99, gap: Number.NaN, ends: 7.4 });
    expect(s.count).toBe(5);
    expect(s.gap).toBe(30);
    expect(s.ends).toBe(2);
    expect(s.pin).toBe(16);
  });
  it('falls back to default colours for bad ones', () => {
    expect(presetColours(def, ['#00ff00', 'red'])).toEqual(['#00ff00', '#111111']);
    expect(presetColours(def, undefined)).toEqual(['#d0202e', '#111111']);
  });
});

describe('smart stretching', () => {
  it('a wider hexagon piece gets more hexagons of the same size', () => {
    const d = defaults('hexagon-fade');
    const s = { ...d.settings, fade: 0 };
    const a = polys(presetPrims('hexagon-fade', 1000, 600, s));
    const b = polys(presetPrims('hexagon-fade', 2000, 600, s));
    expect(b.length).toBeGreaterThan(a.length * 1.7);
    expect(widthOf(b[0].pts)).toBeCloseTo(widthOf(a[0].pts), 6);
  });

  it('stretching racing stripes across keeps the pinstripes the same width', () => {
    const d = defaults('racing-stripes');
    const thin = polys(presetPrims('racing-stripes', 2000, 400, d.settings));
    const tall = polys(presetPrims('racing-stripes', 2000, 800, d.settings));
    const pins = (ps: typeof thin) => ps.filter((p) => p.c === 1).map((p) => heightOf(p.pts));
    expect(pins(tall)).toEqual(pins(thin).map((v) => expect.closeTo(v, 6)));
    expect(heightOf(tall.find((p) => p.c === 0)!.pts)).toBeGreaterThan(heightOf(thin.find((p) => p.c === 0)!.pts) * 2);
  });

  it('a longer sawtooth gets more teeth of the same width', () => {
    const d = defaults('sawtooth');
    const short = polys(presetPrims('sawtooth', 1000, 300, d.settings))[0].pts.length;
    const long = polys(presetPrims('sawtooth', 2000, 300, d.settings))[0].pts.length;
    expect(long).toBeGreaterThan(short * 1.6);
  });

  it('stretching shards keeps the ones already there in place', () => {
    const d = defaults('shards');
    const s = { ...d.settings, fade: 0 };
    const a = polys(presetPrims('shards', 1000, 600, s)).map((p) => p.pts.join(','));
    const b = new Set(polys(presetPrims('shards', 1500, 600, s)).map((p) => p.pts.join(',')));
    expect(a.length).toBeGreaterThan(3);
    expect(a.every((k) => b.has(k))).toBe(true);
  });

  it('a longer barcode keeps its bars and adds more', () => {
    const d = defaults('barcode');
    const a = polys(presetPrims('barcode', 800, 300, d.settings)).map((p) => p.pts.join(','));
    const b = polys(presetPrims('barcode', 1600, 300, d.settings)).map((p) => p.pts.join(','));
    expect(b.length).toBeGreaterThan(a.length * 1.5);
    expect(b.slice(0, a.length - 1)).toEqual(a.slice(0, a.length - 1));
  });

  it('a stretched hockey stick keeps its stripe width', () => {
    const d = defaults('hockey-stick');
    const legHeight = (w: number) => {
      const stripe = polys(presetPrims('hockey-stick', w, 900, d.settings)).find((p) => p.c === 0)!;
      // the left end of the stripe is a vertical edge: its two points at x = 0
      const ys = stripe.pts.filter((_, i) => i % 2 === 1 && stripe.pts[i - 1] === 0);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(legHeight(2200)).toBeCloseTo(150, 6);
    expect(legHeight(4000)).toBeCloseTo(150, 6);
  });

  it('circuit tracks never touch their neighbours', () => {
    const d = defaults('circuit-lines');
    const lines = polys(presetPrims('circuit-lines', 1800, 700, d.settings)).filter((p) => p.c === 0);
    const spans = lines.map((p) => [Math.min(...p.pts.filter((_, i) => i % 2)), Math.max(...p.pts.filter((_, i) => i % 2))]).sort((a, b) => a[0] - b[0]);
    expect(spans.length).toBeGreaterThan(3);
    for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBeGreaterThan(spans[i - 1][1]);
  });

  it('Shuffle changes the layout', () => {
    const d = defaults('shards');
    const a = presetPrims('shards', 1800, 700, { ...d.settings, seed: 1 });
    const b = presetPrims('shards', 1800, 700, { ...d.settings, seed: 2 });
    expect(a).not.toEqual(b);
  });

  it('fades thin out towards the right end', () => {
    const d = defaults('dot-fade');
    const dots = presetPrims('dot-fade', 1600, 600, d.settings).filter((p) => p.kind === 'circle');
    const left = dots.filter((p) => p.x < 400), right = dots.filter((p) => p.x > 1200);
    const avg = (a: typeof dots) => a.reduce((t, p) => t + p.r, 0) / a.length;
    expect(avg(left)).toBeGreaterThan(avg(right) * 2);
  });

  it('never makes more than the element limit, even with tiny cells in a huge box', () => {
    for (const id of ['hexagon-fade', 'dot-fade', 'chequered-flag', 'digital-camo', 'triangle-mosaic', 'shards', 'barcode', 'diagonal-stripes', 'circuit-lines', 'pixel-dissolve', 'stars', 'topographic-lines', 'houndstooth']) {
      const def = presetDef(id)!;
      const tiny: Record<string, number> = {};
      for (const s of def.settings) if (s.type === 'number') tiny[s.key] = s.min;
      const d = defaults(id);
      expect(presetPrims(id, 4096, 4096, { ...d.settings, ...tiny, fade: 0 }).length, id).toBeLessThanOrEqual(MAX_ELEMENTS * 1.2);
    }
  });
});

describe('geometry helpers', () => {
  it('clips a polygon to a convex one', () => {
    const c = clipConvex(rect(-10, -10, 20, 20), rect(0, 0, 100, 100));
    expect(polyArea(c)).toBeCloseTo(100, 6);
    expect(clipConvex(rect(200, 200, 5, 5), rect(0, 0, 100, 100))).toEqual([]);
  });
});
