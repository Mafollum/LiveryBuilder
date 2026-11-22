import type { BrushStroke, ImageItem } from '../../shared/types';
import { drawStroke } from './brush';

interface Entry { assetId: string; canvas: HTMLCanvasElement; strokes: BrushStroke[] }

/** Images with eraser strokes applied, redrawn incrementally while strokes are only appended. */
export class ImageRasterCache {
  private entries = new Map<string, Entry>();

  get(item: ImageItem, image: HTMLImageElement | undefined): CanvasImageSource | undefined {
    if (!image || !item.erase?.length) {
      this.entries.delete(item.id);
      return image;
    }
    let e = this.entries.get(item.id);
    if (e && e.assetId === item.assetId && e.strokes === item.erase) return e.canvas;
    const prev = e && e.assetId === item.assetId ? e.strokes : [];
    const appended = !!e && e.assetId === item.assetId && prev.length <= item.erase.length && prev.every((s, i) => item.erase![i] === s);
    if (!appended) {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth || item.width;
      canvas.height = image.naturalHeight || item.height;
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      e = { assetId: item.assetId, canvas, strokes: [] };
      this.entries.set(item.id, e);
    }
    const ctx = e!.canvas.getContext('2d')!;
    for (let i = appended ? prev.length : 0; i < item.erase.length; i++) drawStroke(ctx, item.erase[i]);
    e!.strokes = item.erase;
    return e!.canvas;
  }

  prune(liveIds: Set<string>): void {
    for (const id of this.entries.keys()) if (!liveIds.has(id)) this.entries.delete(id);
  }
}
