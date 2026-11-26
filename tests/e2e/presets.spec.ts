import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { decodeTga32 } from '../../src/shared/tga';
import { launchApp, makeSandbox, openCar, items, near, texturePixel, textureToClient, type Sandbox } from './helpers';
import type { PresetItem } from '../../src/shared/types';

async function open(sb: Sandbox = makeSandbox()) {
  const { app, page } = await launchApp(sb.env);
  await openCar(page, 'Test Car Alpha — 2025');
  await page.getByRole('button', { name: 'Presets' }).click();
  return { app, page, sb };
}

const lastPreset = async (page: Page) => (await items(page)).at(-1) as PresetItem;
const move = (page: Page, id: string, x: number, y: number) =>
  page.evaluate(([i, px, py]) => window.__livery.getState().updateItem(i, { x: px, y: py }), [id, x, y] as const);

test('clicking a preset adds it in the middle of the view, sized for the template', async () => {
  const { app, page } = await open();
  try {
    await expect(page.getByRole('heading', { name: 'Stripes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Patterns' })).toBeVisible();
    await page.getByRole('button', { name: 'Racing stripes', exact: true }).click();
    const it = await lastPreset(page);
    expect(it).toMatchObject({ type: 'preset', preset: 'racing-stripes', name: 'Racing stripes 1', width: 550, height: 105, finish: 'paint' });
    expect(it.settings).toMatchObject({ count: 2, pin: 4 });
    expect(await page.evaluate(() => window.__livery.getState().selectedId)).toBe(it.id);
    // centred on the middle of the view
    const view = await page.locator('.canvas-holder').boundingBox();
    const centre = await page.evaluate(([x, y]) => window.__livery.clientToTexture(x, y), [view!.x + view!.width / 2, view!.y + view!.height / 2] as const);
    expect(Math.abs(it.x + it.width / 2 - centre.x)).toBeLessThan(2);
    expect(Math.abs(it.y + it.height / 2 - centre.y)).toBeLessThan(2);

    // on the car: the first stripe (red) and the car colour between the pieces of the set
    await move(page, it.id, 120, 120);
    expect(near(await texturePixel(page, 120 + 275, 120 + 24), [208, 32, 46], 2)).toBe(true);
    await page.getByRole('button', { name: 'Racing stripes', exact: true }).click();
    expect((await lastPreset(page)).name).toBe('Racing stripes 2');
  } finally {
    await app.close();
  }
});

test('a preset can be dragged from the panel onto the car', async () => {
  const { app, page } = await open();
  try {
    const holder = (await page.locator('.canvas-holder').boundingBox())!;
    const target = await textureToClient(page, 300, 200);
    await page.dragAndDrop('.preset-tile:has-text("Dot fade")', '.canvas-holder', { targetPosition: { x: target.x - holder.x, y: target.y - holder.y } });
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const it = await lastPreset(page);
    expect(it.preset).toBe('dot-fade');
    expect(Math.abs(it.x + it.width / 2 - 300)).toBeLessThan(3);
    expect(Math.abs(it.y + it.height / 2 - 200)).toBeLessThan(3);
  } finally {
    await app.close();
  }
});

test('stretching a preset makes it bigger without stretching its pattern', async () => {
  const { app, page } = await open();
  try {
    // (a fade spreads over the new length, so check with a piece that has none)
    await page.getByRole('button', { name: 'Honeycomb', exact: true }).click();
    const it = await lastPreset(page);
    await move(page, it.id, 100, 120);
    const before = await page.screenshot({ clip: await clipOf(page, 100, 120, 100 + it.width * 0.3, 120 + it.height) });
    // drag the right-hand handle to double the width
    const a = await textureToClient(page, 100 + it.width, 120 + it.height / 2);
    const b = await textureToClient(page, 100 + it.width * 2, 120 + it.height / 2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 });
    // while dragging, the piece already gets its new size rather than a stretched scale
    const live = await page.evaluate((id) => window.__livery.nodeSize(id), it.id);
    expect(Math.abs(live!.width - it.width * 2)).toBeLessThan(4);
    expect([live!.scaleX, live!.scaleY]).toEqual([1, 1]);
    await page.mouse.up();
    const after = await lastPreset(page);
    expect(Math.abs(after.width - it.width * 2)).toBeLessThan(4);
    expect(after.height).toBeCloseTo(it.height, 0);
    expect([after.scaleX, after.scaleY]).toEqual([1, 1]);
    expect(after.x).toBeCloseTo(100, 0);
    // the left part looks exactly the same: hexagons were added, not widened
    const same = await page.screenshot({ clip: await clipOf(page, 100, 120, 100 + it.width * 0.3, 120 + it.height) });
    expect(differentPixels(same, before)).toBe(0);
    // one undo step brings the old size back
    await page.keyboard.press('Control+z');
    expect((await lastPreset(page)).width).toBe(it.width);
  } finally {
    await app.close();
  }
});

/** Pixels that differ by more than anti-aliasing noise (a stretched pattern differs by far more). */
function differentPixels(a: Buffer, b: Buffer, tol = 24): number {
  const x = PNG.sync.read(a), y = PNG.sync.read(b);
  if (x.width !== y.width || x.height !== y.height) return Infinity;
  let n = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > tol) n++;
  }
  return n;
}

async function clipOf(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const a = await textureToClient(page, x0, y0);
  const b = await textureToClient(page, x1, y1);
  return { x: Math.ceil(a.x) + 1, y: Math.ceil(a.y) + 1, width: Math.floor(b.x - a.x) - 2, height: Math.floor(b.y - a.y) - 2 };
}

test('colours, sliders, choices and Shuffle change the piece, one undo step each', async () => {
  const { app, page } = await open();
  try {
    await page.getByRole('button', { name: 'Racing stripes', exact: true }).click();
    const it = await lastPreset(page);
    const history = () => page.evaluate(() => window.__livery.getState().past.length);
    const h0 = await history();

    const slider = page.getByRole('slider', { name: 'Stripes', exact: true });
    await slider.fill('3');
    await slider.blur();
    expect((await lastPreset(page)).settings.count).toBe(3);
    expect(await history()).toBe(h0 + 1);

    await page.getByLabel('Ends').selectOption({ label: 'Pointed' });
    expect((await lastPreset(page)).settings.ends).toBe(2);

    await page.getByLabel('Stripe colour', { exact: true }).fill('#00ff00');
    await page.getByLabel('Stripe colour', { exact: true }).press('Enter');
    expect((await lastPreset(page)).colours).toEqual(['#00ff00', '#111111']);
    expect(await history()).toBe(h0 + 3);

    await page.locator('.props h3').click(); // leave the colour field so Ctrl+Z undoes, not the field
    await page.keyboard.press('Control+z');
    expect((await lastPreset(page)).colours).toEqual(['#d0202e', '#111111']);
    expect((await lastPreset(page)).settings).toMatchObject({ count: 3, ends: 2 });

    await page.getByRole('button', { name: 'Shards', exact: true }).click();
    const seed = (await lastPreset(page)).settings.seed;
    await page.getByRole('button', { name: 'Shuffle' }).click();
    expect((await lastPreset(page)).settings.seed).not.toBe(seed);
  } finally {
    await app.close();
  }
});

test('preset pieces go into the livery exactly as on screen', async () => {
  const sb = makeSandbox();
  const { app, page } = await open(sb);
  try {
    await page.getByRole('button', { name: 'Chequered flag', exact: true }).click();
    const it = await lastPreset(page);
    await move(page, it.id, 100, 100);
    await page.getByLabel('Finish').selectOption({ label: 'Sticker' });
    // squares are 25 px at this template size: first (black) square at 100..125
    expect(near(await texturePixel(page, 112, 112), [17, 17, 17], 2)).toBe(true);
    expect(near(await texturePixel(page, 137, 112), [255, 255, 255], 2)).toBe(true);
    await page.getByRole('button', { name: 'Send to game' }).click();
    await expect(page.getByText('Sent! Press RELOAD in the showroom.')).toBeVisible({ timeout: 20_000 });
    const dir = join(sb.lmu, 'UserData', 'Liveries');
    const paint = decodeTga32(new Uint8Array(readFileSync(join(dir, 'customskin.tga'))));
    const region = decodeTga32(new Uint8Array(readFileSync(join(dir, 'customskin_region.tga'))));
    const px = (img: { width: number; rgba: Uint8Array }, x: number, y: number) => [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];
    // Levels 10-210: black #111111 -> 23, white -> 210
    expect(px(paint, 112, 112)).toEqual([23, 23, 23]);
    expect(px(paint, 137, 112)).toEqual([210, 210, 210]);
    expect(px(region, 112, 112)).toEqual([255, 255, 255]);
    expect(px(region, 90, 90)).toEqual([0, 0, 0]);
  } finally {
    await app.close();
  }
});

test('presets are saved in projects and come back the same', async () => {
  const sb = makeSandbox();
  const { app, page } = await open(sb);
  const file = join(sb.root, 'p.lmulivery');
  let saved: PresetItem;
  try {
    await page.getByRole('button', { name: 'Wave lines', exact: true }).click();
    await page.getByRole('slider', { name: 'Lines', exact: true }).fill('5');
    await page.getByRole('slider', { name: 'Lines', exact: true }).blur();
    saved = await lastPreset(page);
    await app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as typeof dialog.showSaveDialog;
    }, file);
    await page.locator('.props h3').click();
    await page.keyboard.press('Control+s');
    await expect.poll(() => existsSync(file)).toBe(true);
    // the Presets panel closes with its × and opens again with its button
    await page.getByRole('button', { name: 'Close presets' }).click();
    await expect(page.locator('.presets-panel')).toHaveCount(0);
    await page.getByRole('button', { name: 'Presets' }).click();
    await expect(page.locator('.presets-panel')).toHaveCount(1);
  } finally {
    await app.close();
  }
  const again = await launchApp(sb.env);
  try {
    await expect(again.page.getByRole('button', { name: 'p.lmulivery' })).toBeVisible();
    await again.app.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog;
    }, file);
    await again.page.keyboard.press('Control+o');
    await expect.poll(async () => (await again.page.evaluate(() => window.__livery?.getState().project.items.length)) ?? 0).toBe(1);
    expect(await lastPreset(again.page)).toEqual(saved!);
  } finally {
    await again.app.close();
  }
});

test('every preset in the panel can be added and drawn', async () => {
  const { app, page } = await open();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    const tiles = page.locator('.preset-tile');
    const n = await tiles.count();
    expect(n).toBe(await page.evaluate(() => document.querySelectorAll('.preset-group .preset-tile').length));
    expect(n).toBeGreaterThanOrEqual(29);
    for (let i = 0; i < n; i++) await tiles.nth(i).click();
    await expect.poll(async () => (await items(page)).length).toBe(n);
    expect(new Set((await items(page)).map((it: PresetItem) => it.preset)).size).toBe(n);
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});
