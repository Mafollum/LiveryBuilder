import { DESIGNS, type DesignId, type Prim } from './presetDesigns';

export type { Prim } from './presetDesigns';

/** One adjustable setting of a preset piece (shown as a slider, a dropdown or a Shuffle button). */
export type PresetSetting =
  | { key: string; label: string; type: 'number'; min: number; max: number; default: number; unit: 'px' | '%' | '°' | '' }
  | { key: string; label: string; type: 'choice'; options: string[]; default: number }
  | { key: string; label: string; type: 'shuffle'; default: number };

export interface PresetDef {
  /** stored in the item (PresetItem.preset) */
  id: string;
  name: string;
  group: string;
  design: DesignId;
  /** size when placed, in texture px for a 4096 px template */
  size: [number, number];
  colours: Array<{ label: string; default: string }>;
  settings: PresetSetting[];
}

/** Templates are 4096 px; sizes in px are scaled for smaller ones. */
export const PRESET_REFERENCE_SIZE = 4096;

const num = (key: string, label: string, min: number, max: number, def: number, unit: 'px' | '%' | '°' | '' = ''): PresetSetting => ({ key, label, type: 'number', min, max, default: def, unit });
const choice = (key: string, label: string, options: string[], def = 0): PresetSetting => ({ key, label, type: 'choice', options, default: def });
const shuffle: PresetSetting = { key: 'seed', label: 'Shuffle', type: 'shuffle', default: 1 };
const fade = (def: number) => num('fade', 'Fade', 0, 100, def, '%');

export const PRESET_GROUPS = ['Stripes', 'Arrows & curves', 'Geometric', 'Fades', 'Patterns'] as const;

export const PRESETS: ReadonlyArray<PresetDef> = [
  // ---- Stripes
  {
    id: 'racing-stripes', name: 'Racing stripes', group: 'Stripes', design: 'stripes', size: [2200, 420],
    colours: [{ label: 'Stripe colour', default: '#d0202e' }, { label: 'Pinstripe colour', default: '#111111' }],
    settings: [
      num('count', 'Stripes', 1, 5, 2), num('gap', 'Gap between', 0, 100, 30, '%'),
      num('pin', 'Pinstripe width', 0, 80, 16, 'px'), num('pinGap', 'Pinstripe gap', 0, 80, 14, 'px'),
      choice('ends', 'Ends', ['Square', 'Slanted', 'Pointed']),
    ],
  },
  {
    id: 'colour-bands', name: 'Colour bands', group: 'Stripes', design: 'bands', size: [2200, 330],
    colours: [{ label: 'First band', default: '#00a0e9' }, { label: 'Second band', default: '#1a2b6d' }, { label: 'Third band', default: '#e30613' }],
    settings: [num('count', 'Bands', 2, 3, 3), num('gap', 'Gap between', 0, 100, 0, 'px'), num('slant', 'Slant', 0, 60, 35, '°')],
  },
  {
    id: 'speed-lines', name: 'Speed lines', group: 'Stripes', design: 'speedlines', size: [1800, 380],
    colours: [{ label: 'Line colour', default: '#1d6fe0' }],
    settings: [
      num('count', 'Lines', 2, 20, 7), num('thick', 'Thickness', 2, 120, 22, 'px'),
      num('taper', 'Pointed tail', 0, 100, 80, '%'), num('vary', 'Length variety', 0, 100, 60, '%'), shuffle,
    ],
  },
  {
    id: 'wave-lines', name: 'Wave lines', group: 'Stripes', design: 'waves', size: [2200, 420],
    colours: [{ label: 'Line colour', default: '#1d6fe0' }, { label: 'Every second line', default: '#00b4d8' }],
    settings: [
      num('count', 'Lines', 1, 8, 3), num('length', 'Wave length', 100, 3000, 800, 'px'),
      num('height', 'Wave height', 0, 100, 60, '%'), num('thick', 'Thickness', 4, 200, 34, 'px'),
    ],
  },
  {
    id: 'hockey-stick', name: 'Hockey stick', group: 'Stripes', design: 'hockey', size: [2200, 900],
    colours: [{ label: 'Stripe colour', default: '#d0202e' }, { label: 'Pinstripe colour', default: '#111111' }],
    settings: [
      num('width', 'Stripe width', 10, 600, 150, 'px'), num('pin', 'Pinstripe width', 0, 80, 16, 'px'),
      num('pinGap', 'Pinstripe gap', 0, 80, 14, 'px'), num('corner', 'Rounded corner', 0, 100, 45, '%'),
    ],
  },
  {
    id: 'diagonal-stripes', name: 'Diagonal stripes', group: 'Stripes', design: 'diagonal', size: [1600, 400],
    colours: [{ label: 'Stripe colour', default: '#ffc400' }, { label: 'Second colour', default: '#111111' }],
    settings: [num('width', 'Stripe width', 8, 400, 90, 'px'), num('slant', 'Slant', -60, 60, 40, '°'), choice('second', 'Between stripes', ['Second colour', 'See-through'])],
  },
  {
    id: 'barcode', name: 'Barcode', group: 'Stripes', design: 'barcode', size: [1400, 420],
    colours: [{ label: 'Bar colour', default: '#111111' }],
    settings: [num('unit', 'Thinnest bar', 2, 100, 14, 'px'), num('density', 'Amount', 10, 100, 60, '%'), fade(0), shuffle],
  },
  // ---- Arrows & curves
  {
    id: 'chevrons', name: 'Chevrons', group: 'Arrows & curves', design: 'chevrons', size: [1500, 520],
    colours: [{ label: 'Chevron colour', default: '#ffc400' }],
    settings: [num('count', 'Chevrons', 1, 12, 4), num('thick', 'Thickness', 10, 90, 45, '%'), num('point', 'Point', 0, 100, 50, '%'), fade(0)],
  },
  {
    id: 'sawtooth', name: 'Sawtooth edge', group: 'Arrows & curves', design: 'sawtooth', size: [2200, 300],
    colours: [{ label: 'Colour', default: '#111111' }],
    settings: [num('tooth', 'Tooth width', 20, 800, 180, 'px'), num('depth', 'Tooth depth', 5, 100, 55, '%'), choice('style', 'Teeth', ['Zigzag', 'Saw', 'Blocks'])],
  },
  {
    id: 'swoosh', name: 'Swoosh', group: 'Arrows & curves', design: 'swoosh', size: [2000, 560],
    colours: [{ label: 'Swoosh colour', default: '#e4002b' }, { label: 'Accent colour', default: '#111111' }],
    settings: [
      num('curve', 'Curve', 0, 100, 60, '%'), num('thick', 'Thickness', 10, 100, 45, '%'),
      num('accent', 'Accent width', 0, 80, 18, 'px'), num('accentGap', 'Accent gap', 0, 80, 16, 'px'), choice('shape', 'Shape', ['Arc', 'S-curve']),
    ],
  },
  {
    id: 'sunburst', name: 'Sunburst', group: 'Arrows & curves', design: 'sunburst', size: [1400, 1000],
    colours: [{ label: 'Ray colour', default: '#ffb000' }],
    settings: [num('rays', 'Rays', 4, 48, 18), num('width', 'Ray width', 10, 90, 50, '%'), num('inner', 'Centre gap', 0, 80, 8, '%'), choice('centre', 'Centre', ['Left edge', 'Middle', 'Bottom left'])],
  },
  {
    id: 'flames', name: 'Flames', group: 'Arrows & curves', design: 'flames', size: [1800, 700],
    colours: [{ label: 'Flame colour', default: '#ff5a00' }, { label: 'Inner flame colour', default: '#ffd000' }],
    settings: [num('count', 'Flames', 2, 12, 5), num('vary', 'Length variety', 0, 100, 55, '%'), num('curl', 'Curl', 0, 100, 70, '%'), num('inner', 'Inner flames', 0, 90, 60, '%'), shuffle],
  },
  {
    id: 'lightning-bolt', name: 'Lightning bolt', group: 'Arrows & curves', design: 'bolt', size: [1600, 520],
    colours: [{ label: 'Bolt colour', default: '#ffd000' }],
    settings: [num('zigs', 'Zigzags', 2, 8, 2), num('thick', 'Thickness', 0, 100, 45, '%')],
  },
  // ---- Geometric
  {
    id: 'shards', name: 'Shards', group: 'Geometric', design: 'shards', size: [1800, 720],
    colours: [{ label: 'Shard colour', default: '#e4002b' }, { label: 'Second colour', default: '#111111' }],
    settings: [num('size', 'Shard size', 40, 800, 260, 'px'), num('density', 'Amount', 10, 100, 75, '%'), fade(85), num('mix', 'Second colour amount', 0, 100, 30, '%'), shuffle],
  },
  {
    id: 'triangle-mosaic', name: 'Triangle mosaic', group: 'Geometric', design: 'mosaic', size: [1600, 800],
    colours: [{ label: 'First colour', default: '#1d3f8f' }, { label: 'Second colour', default: '#4fb3e8' }],
    settings: [num('cell', 'Triangle size', 40, 600, 190, 'px'), num('variety', 'Variety', 0, 100, 60, '%'), fade(0), shuffle],
  },
  {
    id: 'hexagon-fade', name: 'Hexagon fade', group: 'Geometric', design: 'hex', size: [1600, 700],
    colours: [{ label: 'Hexagon colour', default: '#111111' }],
    settings: [num('size', 'Hexagon size', 20, 400, 120, 'px'), num('gap', 'Gap', 0, 100, 14, 'px'), fade(75), choice('style', 'Style', ['Filled', 'Outline'])],
  },
  {
    id: 'honeycomb', name: 'Honeycomb', group: 'Geometric', design: 'hex', size: [1400, 700],
    colours: [{ label: 'Line colour', default: '#111111' }],
    settings: [num('size', 'Hexagon size', 20, 400, 110, 'px'), num('gap', 'Line width', 0, 100, 12, 'px'), fade(0), choice('style', 'Style', ['Filled', 'Outline'], 1)],
  },
  {
    id: 'circuit-lines', name: 'Circuit lines', group: 'Geometric', design: 'circuit', size: [1800, 700],
    colours: [{ label: 'Line colour', default: '#00a3c4' }, { label: 'Pad colour', default: '#0a3d62' }],
    settings: [
      num('spacing', 'Line spacing', 20, 400, 70, 'px'), num('thick', 'Line width', 2, 60, 10, 'px'),
      num('density', 'Amount', 10, 100, 75, '%'), fade(60), choice('pads', 'Ends', ['Rings', 'Dots']), shuffle,
    ],
  },
  // ---- Fades
  {
    id: 'colour-fade', name: 'Colour fade', group: 'Fades', design: 'fade', size: [1600, 600],
    colours: [{ label: 'Colour', default: '#1d6fe0' }, { label: 'Second colour', default: '#111111' }],
    settings: [num('start', 'Fade starts', 0, 100, 0, '%'), num('end', 'Fade ends', 0, 100, 100, '%'), choice('ends', 'Fades into', ['See-through', 'Second colour'])],
  },
  {
    id: 'dot-fade', name: 'Dot fade', group: 'Fades', design: 'dots', size: [1600, 600],
    colours: [{ label: 'Dot colour', default: '#111111' }],
    settings: [
      num('spacing', 'Dot spacing', 8, 300, 64, 'px'), num('dot', 'Largest dot', 10, 150, 100, '%'),
      num('start', 'Fade starts', 0, 90, 0, '%'), choice('grid', 'Rows', ['Offset', 'Straight']), choice('shape', 'Dots', ['Round', 'Square']),
    ],
  },
  {
    id: 'line-fade', name: 'Line fade', group: 'Fades', design: 'linefade', size: [1600, 500],
    colours: [{ label: 'Line colour', default: '#111111' }],
    settings: [num('spacing', 'Line spacing', 10, 400, 80, 'px'), num('thick', 'Thickest line', 10, 100, 90, '%'), num('slant', 'Slant', -60, 60, 25, '°'), num('start', 'Fade starts', 0, 90, 0, '%')],
  },
  {
    id: 'chequered-fade', name: 'Chequered fade', group: 'Fades', design: 'checker', size: [1600, 500],
    colours: [{ label: 'Square colour', default: '#111111' }, { label: 'Other square colour', default: '#ffffff' }],
    settings: [num('square', 'Square size', 10, 400, 90, 'px'), fade(85), choice('squares', 'Squares', ['Both colours', 'First colour only'], 1)],
  },
  {
    id: 'pixel-dissolve', name: 'Pixel dissolve', group: 'Fades', design: 'dissolve', size: [1600, 600],
    colours: [{ label: 'Pixel colour', default: '#111111' }],
    settings: [num('square', 'Pixel size', 8, 300, 50, 'px'), num('start', 'Dissolve starts', 0, 90, 20, '%'), num('gap', 'Gap', 0, 60, 0, 'px'), shuffle],
  },
  // ---- Patterns
  {
    id: 'chequered-flag', name: 'Chequered flag', group: 'Patterns', design: 'checker', size: [1400, 500],
    colours: [{ label: 'Square colour', default: '#111111' }, { label: 'Other square colour', default: '#ffffff' }],
    settings: [num('square', 'Square size', 10, 400, 100, 'px'), fade(0), choice('squares', 'Squares', ['Both colours', 'First colour only'])],
  },
  {
    id: 'digital-camo', name: 'Digital camo', group: 'Patterns', design: 'camo', size: [1400, 700],
    colours: [{ label: 'Base colour', default: '#2b2f33' }, { label: 'Middle colour', default: '#5d646b' }, { label: 'Light colour', default: '#9aa2a9' }],
    settings: [num('pixel', 'Pixel size', 8, 200, 40, 'px'), num('blob', 'Blob size', 2, 20, 5), fade(0), shuffle],
  },
  {
    id: 'tiger-stripes', name: 'Tiger stripes', group: 'Patterns', design: 'tiger', size: [1600, 620],
    colours: [{ label: 'Stripe colour', default: '#111111' }],
    settings: [num('spacing', 'Spacing', 40, 800, 200, 'px'), num('thick', 'Thickness', 10, 90, 40, '%'), num('wobble', 'Wobble', 0, 100, 50, '%'), shuffle],
  },
  {
    id: 'stars', name: 'Stars', group: 'Patterns', design: 'stars', size: [1600, 600],
    colours: [{ label: 'Star colour', default: '#1d3f8f' }],
    settings: [
      num('size', 'Star size', 10, 600, 110, 'px'), num('spacing', 'Spacing', 20, 800, 170, 'px'), num('points', 'Points', 4, 8, 5),
      num('jitter', 'Scatter', 0, 100, 60, '%'), fade(60), shuffle,
    ],
  },
  {
    id: 'topographic-lines', name: 'Topographic lines', group: 'Patterns', design: 'topo', size: [1600, 800],
    colours: [{ label: 'Line colour', default: '#111111' }],
    settings: [num('scale', 'Hill size', 100, 2000, 600, 'px'), num('lines', 'Lines', 3, 20, 10), num('thick', 'Line width', 2, 60, 9, 'px'), shuffle],
  },
  {
    id: 'houndstooth', name: 'Houndstooth', group: 'Patterns', design: 'houndstooth', size: [1400, 600],
    colours: [{ label: 'Check colour', default: '#111111' }, { label: 'Second colour', default: '#ffffff' }],
    settings: [num('size', 'Check size', 10, 300, 60, 'px'), choice('background', 'Between checks', ['Second colour', 'See-through'])],
  },
];

export function presetDef(id: string): PresetDef | undefined {
  return PRESETS.find((p) => p.id === id);
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The piece's settings with missing or out-of-range values replaced (older or edited files stay drawable). */
export function presetSettings(def: PresetDef, raw: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of def.settings) {
    const v = raw?.[s.key];
    const ok = typeof v === 'number' && Number.isFinite(v);
    if (s.type === 'number') out[s.key] = ok ? Math.min(s.max, Math.max(s.min, v)) : s.default;
    else if (s.type === 'choice') out[s.key] = ok ? Math.min(s.options.length - 1, Math.max(0, Math.round(v))) : s.default;
    else out[s.key] = ok ? Math.round(v) : s.default;
  }
  return out;
}

export function presetColours(def: PresetDef, raw: string[] | undefined): string[] {
  return def.colours.map((c, i) => (raw && HEX.test(raw[i] ?? '') ? raw[i] : c.default));
}

/** Default size and settings for a template `textureWidth` px wide (px values scale with the template). */
export function presetDefaults(def: PresetDef, textureWidth: number): { width: number; height: number; settings: Record<string, number>; colours: string[] } {
  const k = textureWidth / PRESET_REFERENCE_SIZE;
  const settings: Record<string, number> = {};
  for (const s of def.settings) {
    settings[s.key] = s.type === 'number' && s.unit === 'px' ? Math.min(s.max, Math.max(s.min, Math.round(s.default * k))) : s.default;
  }
  return { width: Math.round(def.size[0] * k), height: Math.round(def.size[1] * k), settings, colours: def.colours.map((c) => c.default) };
}

/**
 * What a piece draws inside its own box (0,0)-(width,height): polygons, circles and fades whose
 * colours are slot numbers. Sizes in px are absolute, so a stretched box repeats the pattern instead
 * of stretching it. Unknown pieces draw nothing.
 */
export function presetPrims(presetId: string, width: number, height: number, rawSettings?: Record<string, number>): Prim[] {
  const def = presetDef(presetId);
  if (!def || !(width > 0) || !(height > 0)) return [];
  return DESIGNS[def.design](width, height, presetSettings(def, rawSettings));
}
