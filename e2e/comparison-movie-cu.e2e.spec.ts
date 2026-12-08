import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs/promises';

const small = process.env.PW_MOVIE_SMALL_FIXTURE === '1';
const reference = small ? 'AF-Q13895-F1-model_v6.cif' : '6XU6.cif';
const aligned = small ? 'AF-Q13895-F1-model_v6.cif' : '6xu8.cif';
const chain = small ? 'A' : 'CU';

test('comparison previews and exports a synchronized movie', async ({ page }) => {
  test.setTimeout(600000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  await page.click('#viewer-column-A-alignedto-load-btn');
  await page.setInputFiles('#viewer-column-A-alignedto-file-input', path.resolve('data/input', reference));
  await expect(page.locator('#viewer-column-A').getByRole('button', { name: small ? /Hide AF-Q13895/i : /Hide 6XU6/i })).toBeVisible({ timeout: 120000 });
  await page.click('#viewer-column-B-aligned-load-btn');
  await page.setInputFiles('#viewer-column-B-aligned-file-input', path.resolve('data/input', aligned));
  await expect(page.locator('#viewer-column-B').getByRole('button', { name: small ? /Hide AF-Q13895/i : /Hide 6XU8/i })).toBeVisible({ timeout: 120000 });

  for (const [viewer, role] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#viewer-column-${viewer}-${role}-chain-controls-toggle-btn`);
    await page.click(`#viewer-column-${viewer}-${role}-select-chain-controls-toggle-btn`);
    await page.getByTestId(`viewer-column-${viewer}-chain-table-row-${chain}`).click();
  }
  await page.click('#generalcontrols-realign-btn');
  await expect.poll(async () => page.evaluate(() => (window as any).__ribocodeTestApi?.getLastRealignMetrics?.()?.chain?.atomPairCount), { timeout: 60000 }).toBeGreaterThan(90);
  await page.click('#viewer-column-A-alignedto-zoom-chain-btn');
  await page.click('#viewer-column-B-aligned-zoom-chain-btn');
  await page.waitForTimeout(2000);
  await page.click('#generalcontrols-sync-select');
  await page.getByRole('button', { name: 'Comparison movie (experimental)' }).click();
  await page.getByLabel('Duration', { exact: true }).selectOption('4');
  const snapshots = () => page.evaluate(() => (window as any).__ribocodeTestApi.getCameraSnapshots());
  const before = await snapshots();
  await page.getByRole('button', { name: 'Preview orbit' }).click();
  await page.waitForTimeout(1500);
  const during = await snapshots();
  expect(during.viewerA.position).not.toEqual(before.viewerA.position);
  expect(during.viewerB.position).not.toEqual(before.viewerB.position);
  await expect(page.getByText('Preview complete.')).toBeVisible({ timeout: 30000 });
  const after = await snapshots();
  expect(after).toEqual(before);
  await expect(page.locator('#generalcontrols-sync-select')).toHaveText('Sync: On');

  const downloadPromise = Promise.race([
    page.waitForEvent('download', { timeout: 420000 }),
    page.getByRole('alert').waitFor({ state: 'visible', timeout: 420000 }).then(async () => {
      throw new Error(`Movie export failed: ${await page.getByRole('alert').innerText()}`);
    }),
  ]);
  await page.getByRole('button', { name: 'Export MP4' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`ribocode-${chain}-${chain}-orbit.mp4`);
  const filename = await download.path();
  const bytes = await fs.readFile(filename!);
  expect(bytes.length).toBeGreaterThan(10000);
  expect(bytes.subarray(4, 8).toString()).toBe('ftyp');
  const decoded = await page.evaluate(async base64 => {
    const binary = atob(base64);
    const data = Uint8Array.from(binary, char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }));
    try {
      const video = document.createElement('video');
      video.src = url;
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error('Exported MP4 could not be decoded.'));
      });
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d')!;
      const sample = async (time: number) => {
        if (time) {
          video.currentTime = time;
          await new Promise<void>((resolve, reject) => {
            video.onseeked = () => resolve();
            video.onerror = () => reject(new Error('Could not seek in exported MP4.'));
          });
        }
        context.drawImage(video, 0, 0);
        return context.getImageData(0, 32, canvas.width, canvas.height - 32).data;
      };
      const first = await sample(0);
      const second = await sample(1.5);
      let leftChanged = 0, rightChanged = 0;
      for (let y = 0; y < 360; y++) for (let x = 0; x < 720; x++) {
        const index = (y * 720 + x) * 4;
        const difference = Math.abs(first[index] - second[index])
          + Math.abs(first[index + 1] - second[index + 1])
          + Math.abs(first[index + 2] - second[index + 2]);
        if (x < 360) leftChanged += difference;
        else rightChanged += difference;
      }
      return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, leftChanged, rightChanged };
    } finally {
      URL.revokeObjectURL(url);
    }
  }, bytes.toString('base64'));
  expect(decoded.width).toBe(720);
  expect(decoded.height).toBe(392);
  expect(decoded.duration).toBeCloseTo(4, 1);
  expect(decoded.leftChanged).toBeGreaterThan(10000);
  expect(decoded.rightChanged).toBeGreaterThan(10000);
  expect(await snapshots()).toEqual(before);
  await expect(page.locator('#generalcontrols-sync-select')).toHaveText('Sync: On');
});
