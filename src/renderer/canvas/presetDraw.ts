import { presetPrims, type Prim } from '../../shared/presets';
import type { Paint } from '../../shared/presetDesigns';

function rgb(hex: string): [number, number, number] {
  const v = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function colourOf(colours: string[], p: Paint): string {
  const a = colours[p.c] ?? '#000000';
  if (p.c2 === undefined || p.mix === undefined) return a;
  const x = rgb(a), y = rgb(colours[p.c2] ?? a);
  const m = p.mix;
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * m)).join(',')})`;
}

function trace(ctx: CanvasRenderingContext2D, p: Prim): void {
  if (p.kind === 'circle') {
    ctx.moveTo(p.x + p.r, p.y);
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    return;
  }
  if (p.kind !== 'poly') return;
  for (const ring of [p.pts, ...(p.holes ?? [])]) {
    ctx.moveTo(ring[0], ring[1]);
    for (let i = 2; i < ring.length; i += 2) ctx.lineTo(ring[i], ring[i + 1]);
    ctx.closePath();
  }
}

/**
 * Draws a piece's primitives inside its box (clipped to it). Neighbouring primitives of the same
 * colour go into one path, so tiled patterns show no hairlines between their parts.
 */
export function drawPrims(ctx: CanvasRenderingContext2D, prims: Prim[], colours: string[], w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  const baseAlpha = ctx.globalAlpha;
  const m = ctx.getTransform();
  // about one screen pixel, whatever the zoom
  const seal = 1.2 / (Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1);
  let i = 0;
  while (i < prims.length) {
    const p = prims[i];
    if (p.kind === 'fade') {
      const [r, g, b] = rgb(colours[p.c] ?? '#000000');
      const grad = ctx.createLinearGradient(p.x0, 0, p.x1, 0);
      grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
      if (p.c2 === null) grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      else grad.addColorStop(1, `rgb(${rgb(colours[p.c2] ?? '#000000').join(',')})`);
      ctx.globalAlpha = baseAlpha;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      i++;
      continue;
    }
    const style = colourOf(colours, p);
    const alpha = p.alpha ?? 1;
    ctx.globalAlpha = baseAlpha * alpha;
    ctx.fillStyle = style;
    ctx.beginPath();
    if (p.kind === 'poly' && p.seal) {
      trace(ctx, p);
      ctx.fill();
      ctx.strokeStyle = style;
      ctx.lineWidth = seal;
      ctx.lineJoin = 'round';
      ctx.stroke();
      i++;
      continue;
    }
    let j = i;
    while (j < prims.length) {
      const q = prims[j];
      if (q.kind === 'fade' || (q.kind === 'poly' && q.seal) || (q.alpha ?? 1) !== alpha || colourOf(colours, q) !== style) break;
      trace(ctx, q);
      j++;
    }
    ctx.fill('nonzero');
    i = j;
  }
  ctx.restore();
}

/** Remembers a piece's primitives until its size or settings change (colours don't affect them). */
export class PrimCache {
  private key = '';
  private prims: Prim[] = [];

  get(presetId: string, w: number, h: number, settings: Record<string, number>): Prim[] {
    const key = `${presetId}|${w}|${h}|${JSON.stringify(settings)}`;
    if (key !== this.key) {
      this.key = key;
      this.prims = presetPrims(presetId, w, h, settings);
    }
    return this.prims;
  }
}

/** Draws a piece with its default look into a small preview canvas. */
export function drawPresetPreview(canvas: HTMLCanvasElement, presetId: string, boxW: number, boxH: number, settings: Record<string, number>, colours: string[], background: string): void {
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pad = canvas.width * 0.06;
  const s = Math.min((canvas.width - 2 * pad) / boxW, (canvas.height - 2 * pad) / boxH);
  ctx.setTransform(s, 0, 0, s, (canvas.width - boxW * s) / 2, (canvas.height - boxH * s) / 2);
  drawPrims(ctx, presetPrims(presetId, boxW, boxH, settings), colours, boxW, boxH);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
