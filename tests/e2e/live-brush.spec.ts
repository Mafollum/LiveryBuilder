import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeTga32 } from '../../src/shared/tga';
import { launchApp, makeSandbox, openCar, dragTexture, dragHold, screenSamples, texturePixel, items, near, type Sandbox } from './helpers';

async function start() {
  const sb = makeSandbox();
  const { app, page } = await launchApp(sb.env);
  await openCar(page, 'Test Car Alpha — 2025');
  return { sb, app, page };
}
async function brush(page: Page, type: string, size: number) {
  await page.getByRole('button', { name: 'Brush', exact: true }).click();
  await page.getByLabel('Brush type').selectOption({ label: type });
  await page.getByLabel('Brush colour').fill('#0000ff');
  await page.getByLabel('Brush colour').press('Enter');
  await page.getByLabel('Brush size').fill(String(size));
  await page.getByLabel('Brush size').press('Enter');
}
const blueish = (p: number[]) => p[2] > p[0] + 60;
const meanDiff = (a: number[][], b: number[][]) => a.reduce((s, p, i) => s + Math.abs(p[0] - b[i][0]) + Math.abs(p[1] - b[i][1]) + Math.abs(p[2] - b[i][2]), 0) / (a.length * 3);

test('while drawing, the stroke already looks like the chosen brush (and the same after letting go)', async () => {
  const { app, page } = await start();
  try {
    await brush(page, 'Spray', 40);
    await dragHold(page, [150, 150], [450, 150]);
    const during = await screenSamples(page, 250, 135, 350, 165, 2);
    const share = during.filter(blueish).length / during.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.8); // speckled, not a solid line
    await page.mouse.up();
    await page.waitForTimeout(200);
    const after = await screenSamples(page, 250, 135, 350, 165, 2);
    expect(meanDiff(during, after)).toBeLessThan(8);
  } finally { await app.close(); }
});

test('while erasing brush paint, the paint already disappears', async () => {
  const { app, page } = await start();
  try {
    await brush(page, 'Hard round', 40);
    await dragTexture(page, [150, 150], [450, 150]);
    await page.getByRole('button', { name: 'Eraser', exact: true }).click();
    await dragHold(page, [140, 150], [460, 150]);
    await expect.poll(() => texturePixel(page, 300, 150)).toEqual([255, 255, 255]);
    await page.mouse.up();
  } finally { await app.close(); }
});

async function redImageOnCar(page: Page) {
  const p = new PNG({ width: 200, height: 100 });
  for (let i = 0; i < p.data.length; i += 4) p.data.set([255, 0, 0, 255], i);
  await page.locator('input[type=file]').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: PNG.sync.write(p) });
  await expect.poll(async () => (await items(page)).length).toBe(1);
  await page.evaluate(() => {
    const s = window.__livery.getState();
    s.updateItem(s.project.items[0].id, { x: 650, y: 650, scaleX: 1, scaleY: 1 });
  });
}
async function exported(page: Page, sb: Sandbox) {
  const dismiss = page.getByRole('button', { name: 'Dismiss' });
  if (await dismiss.isVisible()) await dismiss.click();
  await page.getByRole('button', { name: 'Send to game' }).click();
  await expect(page.getByText('Sent! Press RELOAD in the showroom.')).toBeVisible({ timeout: 20_000 });
  const dir = join(sb.lmu, 'UserData', 'Liveries');
  const paint = decodeTga32(new Uint8Array(readFileSync(join(dir, 'customskin.tga'))));
  const region = decodeTga32(new Uint8Array(readFileSync(join(dir, 'customskin_region.tga'))));
  const at = (img: typeof paint, x: number, y: number) => [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];
  return { paint: (x: number, y: number) => at(paint, x, y), region: (x: number, y: number) => at(region, x, y) };
}

test('the eraser works on images: live, in the livery, undoable, and Restore original brings it back', async () => {
  const { sb, app, page } = await start();
  try {
    await redImageOnCar(page);
    expect(near(await texturePixel(page, 750, 700), [255, 0, 0])).toBe(true);
    await page.getByRole('button', { name: 'Eraser', exact: true }).click();
    await page.getByLabel('Brush size').fill('20');
    await page.getByLabel('Brush size').press('Enter');
    await dragHold(page, [660, 700], [840, 700]);
    await expect.poll(() => texturePixel(page, 750, 700)).toEqual([255, 255, 255]); // erased while dragging
    await page.mouse.up();
    await expect.poll(async () => (await items(page))[0].erase?.length ?? 0).toBe(1);
    let out = await exported(page, sb);
    expect(out.paint(750, 700)).toEqual([210, 210, 210]); // erased: car colour
    expect(out.region(750, 700)).toEqual([0, 0, 0]);
    expect(out.paint(750, 660)).toEqual([210, 10, 10]); // the rest of the image is still there
    expect(out.region(750, 660)).toEqual([255, 255, 255]);

    await page.keyboard.press('Control+z');
    out = await exported(page, sb);
    expect(out.paint(750, 700)).toEqual([210, 10, 10]);

    await page.keyboard.press('Control+y');
    await page.getByRole('button', { name: 'Select' }).click();
    await page.getByRole('button', { name: 'Restore original' }).click();
    out = await exported(page, sb);
    expect(out.paint(750, 700)).toEqual([210, 10, 10]);
  } finally { await app.close(); }
});
