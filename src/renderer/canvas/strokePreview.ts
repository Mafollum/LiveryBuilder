import Konva from 'konva';
import type { BrushStroke, Item } from '../../shared/types';
import { drawStroke, strokeBounds } from './brush';
import type { CanvasView } from './CanvasView';

/** What a stroke is drawn onto: an existing brush or image item (its current picture), or a new brush item. */
export interface PreviewTarget {
  item: Item | null;
  /** current picture of the item in its own coordinates (for erasing) */
  base?: { image: CanvasImageSource; x: number; y: number; width: number; height: number };
}

/**
 * Shows a stroke while it is being drawn exactly as it will look: painted strokes are drawn with the
 * real brush; erasing shows the item with the erasure applied. Placed in the items layer right above
 * the target, so stickers and the off-car veil still cover it like the final result.
 */
export class StrokePreview {
  private group: Konva.Group;
  private image = new Konva.Image({ image: undefined, listening: false });
  private work: HTMLCanvasElement | null = null;
  private frame = 0;
  private stroke: BrushStroke | null = null;

  private layer: Konva.Layer;

  constructor(private view: CanvasView, private target: PreviewTarget) {
    this.layer = view.items;
    const t = target.item;
    this.group = new Konva.Group({
      x: t?.x ?? 0,
      y: t?.y ?? 0,
      rotation: t?.rotation ?? 0,
      scaleX: t?.scaleX ?? 1,
      scaleY: t?.scaleY ?? 1,
      opacity: t?.opacity ?? 1,
      listening: false,
    });
    this.group.add(this.image);
    if (target.base) {
      const b = target.base;
      this.work = document.createElement('canvas');
      this.work.width = Math.max(1, b.width);
      this.work.height = Math.max(1, b.height);
      this.work.getContext('2d')!.drawImage(b.image, 0, 0);
      this.image.setAttrs({ image: this.work, x: b.x, y: b.y, width: this.work.width, height: this.work.height });
    }
    // erasing replaces the item while dragging; painting adds on top of it
    view.beginEditing(target.base ? target.item?.id ?? null : null, this.group);
    if (!target.base && target.item) this.group.zIndex(Math.min(this.layer.children.length - 1, (view.itemNode(target.item.id)?.zIndex() ?? 0) + 1));
  }

  /** Schedules a redraw with the stroke as it is now. */
  update(stroke: BrushStroke): void {
    this.stroke = stroke;
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private render(): void {
    const s = this.stroke;
    const bounds = s && strokeBounds(s);
    if (!s || !bounds) return;
    if (this.work && this.target.base) {
      const b = this.target.base;
      const ctx = this.work.getContext('2d')!;
      // restore the stroke's area from the original picture, then erase the whole stroke again
      const rx = Math.max(0, Math.floor(bounds.x - b.x)), ry = Math.max(0, Math.floor(bounds.y - b.y));
      const rw = Math.min(this.work.width, Math.ceil(bounds.x - b.x + bounds.w)) - rx;
      const rh = Math.min(this.work.height, Math.ceil(bounds.y - b.y + bounds.h)) - ry;
      if (rw > 0 && rh > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'copy';
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();
        ctx.drawImage(b.image, 0, 0);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();
        ctx.translate(-b.x, -b.y);
        drawStroke(ctx, s);
        ctx.restore();
      }
    } else {
      const c = document.createElement('canvas');
      c.width = Math.max(1, bounds.w);
      c.height = Math.max(1, bounds.h);
      const ctx = c.getContext('2d')!;
      ctx.translate(-bounds.x, -bounds.y);
      drawStroke(ctx, s);
      this.image.setAttrs({ image: c, x: bounds.x, y: bounds.y, width: c.width, height: c.height });
    }
    this.layer.batchDraw();
  }

  /** Draws the latest state immediately (used right before committing). */
  flush(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.render();
  }

  destroy(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.view.endEditing();
  }
}
