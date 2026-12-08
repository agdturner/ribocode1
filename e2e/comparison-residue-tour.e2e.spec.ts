import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs/promises';

test.use({ actionTimeout: 90000 });

test('CU and CP residue tour previews and exports local alignments and restores the viewers', async ({ page }) => {
  test.setTimeout(3000000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  await page.setInputFiles('#viewer-column-A-alignedto-file-input', path.resolve('data/input/6XU6.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU6/i })).toBeVisible({ timeout: 120000 });
  await page.setInputFiles('#viewer-column-B-aligned-file-input', path.resolve('data/input/6xu8.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU8/i })).toBeVisible({ timeout: 120000 });

  for (const [viewer, mode] of [
    ['A', 'alignedto'],
    ['B', 'aligned'],
  ] as const) {
    const prefix = `viewer-column-${viewer}-${mode}`;
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#${prefix}-chain-controls-toggle-btn`);
    await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId(`viewer-column-${viewer}-chain-table-row-CU`).click();
    await page.click(`#${prefix}-select-chain2-controls-toggle-btn`);
    await page.getByTestId(`${prefix}-chain2-chain-table-row-CP`).click();
    for (const suffix of ['', '2']) {
      await page.click(`#${prefix}-residue${suffix}-controls-toggle-btn`);
      const select = page.locator(`#${prefix}-residue${suffix}-select`);
      await expect.poll(() => select.locator('option').count(), { timeout: 30000 }).toBeGreaterThan(1);
      await page.click(`#${prefix}-residue${suffix}-select-all-btn`);
    }
    await page.click(`#${prefix}-visibility-controls-toggle-btn`);
    await page.click(`#${prefix}-dim-unselected-toggle-btn`);
    await page.click(`#${prefix}-representation-controls-toggle-btn`);
    await page.selectOption(`#${prefix}-color-mode-select`, 'residue-type');
  }
  const motions = ['Orbit horizontal', 'Orbit vertical', 'Fly along axis'];
  // Sets each stop's motions and duration; stops with no motions pause briefly.
  const plan = async (stops: { motions: string[]; seconds?: string }[]) => {
    for (const [index, stop] of stops.entries()) {
      for (const motion of motions) await page.getByLabel(`Stop ${index + 1}: ${motion}`).setChecked(stop.motions.includes(motion));
      if (stop.seconds) await page.getByLabel(`Stop ${index + 1} duration (seconds)`).selectOption(stop.seconds);
    }
  };
  await page.getByRole('button', { name: 'Movie', exact: true }).click();
  await expect(page.getByLabel('Movie stops').locator('li')).toHaveCount(2);
  await expect(page.getByLabel('Movie stops').locator('li').nth(0)).toContainText('CU');
  await expect(page.getByLabel('Movie stops').locator('li').nth(1)).toContainText('CP');
  for (const stop of [1, 2]) {
    for (const motion of motions) await expect(page.getByLabel(`Stop ${stop}: ${motion}`)).toBeChecked();
    await expect(page.getByLabel(`Stop ${stop} duration (seconds)`)).toHaveValue('48');
  }
  await expect(page.getByText(/Total duration: 100 seconds/)).toBeVisible();
  // Orbit both directions at CU, then pause at CP.
  await plan([{ motions: motions.slice(0, 2), seconds: '24' }, { motions: [] }]);
  await expect(page.getByText(/Total duration: 36 seconds/)).toBeVisible();
  await page.waitForTimeout(10000);
  const state = () => page.evaluate(() => ({
    cameras: (window as any).__ribocodeTestApi.getCameraSnapshots(),
    representations: (window as any).__ribocodeTestApi.getAlignedRepresentationTransforms(),
  }));
  const before = await state();
  expect(before.representations.every((reps: unknown[]) => reps.length > 0)).toBe(true);
  await page.getByRole('button', { name: 'Preview residue tour' }).click();
  await expect(page.getByLabel('Residue tour alignment reports').locator('li')).toHaveCount(2, { timeout: 90000 });
  await expect(page.getByLabel('Residue tour alignment reports')).toContainText('insertion codes unknown');
  await expect(page.getByLabel('Residue tour alignment reports')).toContainText('ordered atom pairs');
  await expect.poll(async () => (await state()).representations, { timeout: 120000 }).not.toEqual(before.representations);
  const boundsErrors: number[] = [];
  for (let i = 0; i < 5; i++) {
    boundsErrors.push(await page.evaluate(() => (window as any).__ribocodeTestApi.getAlignedRenderBoundsError()));
    await page.waitForTimeout(500);
  }
  expect(Math.max(...boundsErrors)).toBeLessThan(0.01);
  await expect(page.getByText('Residue tour preview complete.')).toBeVisible({ timeout: 90000 });
  expect(await state()).toEqual(before);

  // Preview follows wall-clock time, so use the normal duration to sample flight frames with software WebGL.
  await plan([{ motions: ['Fly along axis'], seconds: '48' }, { motions: ['Fly along axis'], seconds: '48' }]);
  await page.evaluate(() => {
    const seen: string[] = [];
    const separations: number[] = [];
    (window as any).__tourStatuses = seen;
    (window as any).__trackSeparations = separations;
    new MutationObserver(() => document.querySelectorAll('[role="status"]').forEach(node => {
      const text = node.textContent ?? '';
      if (text.startsWith('Tour:') && seen.at(-1) !== text) {
        seen.push(text);
        if (text.includes('Tracking:')) {
          const { viewerA, viewerB } = (window as any).__ribocodeTestApi.getRawCameraSnapshots();
          separations.push(Math.hypot(...[0, 1, 2].map(k => viewerA.target[k] - viewerB.target[k])));
        }
      }
    })).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole('button', { name: 'Preview residue tour' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__tourStatuses.some((text: string) => text.includes('Tracking:'))), { timeout: 240000 }).toBe(true);
  expect(await page.evaluate(() => (window as any).__ribocodeTestApi.getAlignedRenderBoundsError())).toBeLessThan(0.01);
  await expect(page.getByText('Residue tour preview complete.')).toBeVisible({ timeout: 240000 });
  const statuses = await page.evaluate(() => (window as any).__tourStatuses as string[]);
  await expect(page.getByRole('list', { name: 'Residue tour alignment reports' })).not.toContainText('no clear long axis');
  // Software WebGL renders only a few preview frames per stop, so check the labels of whichever tracking frames were sampled.
  const tracking = statuses.filter(text => text.includes('Tracking:'));
  expect(tracking.length, JSON.stringify(statuses)).toBeGreaterThan(0);
  // Both viewers follow one shared track through the superposed selections.
  const separations = await page.evaluate(() => (window as any).__trackSeparations as number[]);
  expect(separations.length).toBeGreaterThan(0);
  expect(Math.max(...separations)).toBeLessThan(0.01);
  for (const text of tracking) expect(text).toMatch(/^Tour: (CU|CP) [A-Z0-9]{1,3} \S+ \/ Tracking: \1 [A-Z0-9]{1,3} \S+( \(return\))?$/);
  expect(await state()).toEqual(before);

  await plan([{ motions, seconds: '96' }, { motions, seconds: '96' }]);
  await page.getByRole('button', { name: 'Preview residue tour' }).click();
  await expect.poll(async () => (await state()).representations, { timeout: 120000 }).not.toEqual(before.representations);
  // Software WebGL blocks the page for seconds per preview frame, so dispatch the click directly
  // rather than waiting through Playwright's multi-round-trip actionability checks.
  await page.getByRole('button', { name: 'Pause', exact: true }).dispatchEvent('click');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 120000 });
  const paused = await state();
  await page.waitForTimeout(3000);
  expect(await state()).toEqual(paused);
  await page.getByRole('button', { name: 'Play', exact: true }).dispatchEvent('click');
  await expect.poll(state, { timeout: 120000 }).not.toEqual(paused);
  await page.getByRole('button', { name: 'Pause', exact: true }).dispatchEvent('click');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 120000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).dispatchEvent('click');
  await expect(page.getByText('Preview stopped.')).toBeVisible({ timeout: 120000 });
  expect(await state()).toEqual(before);
  let downloaded = false;
  page.on('download', () => { downloaded = true; });
  await page.getByRole('button', { name: 'Export residue tour MP4' }).click();
  await expect(page.getByRole('button', { name: 'Cancel export' })).toBeVisible({ timeout: 120000 });
  await expect(page.getByText(/Rendering frame [1-9]/).first()).toBeVisible({ timeout: 180000 });
  await page.getByRole('button', { name: 'Cancel export' }).dispatchEvent('click');
  await expect(page.getByText('Export cancelled.')).toBeVisible({ timeout: 120000 });
  expect(await state()).toEqual(before);
  expect(downloaded).toBe(false);
  if (process.env.PW_TOUR_PREVIEW_ONLY === '1') return;
  // Pause at each stop to keep the software-rendered export short: 8 + 8 + 4 seconds.
  await plan([{ motions: [] }, { motions: [] }]);
  await expect(page.getByText(/Total duration: 20 seconds/)).toBeVisible();
  console.log('Preview and cancellation restored both viewers; starting MP4 export.');

  const download = Promise.race([
    page.waitForEvent('download', { timeout: 2400000 }),
    page.getByRole('alert').waitFor({ state: 'visible', timeout: 2400000 }).then(async () => {
      throw new Error(`Movie export failed: ${await page.getByRole('alert').innerText()}`);
    }),
  ]);
  await page.getByRole('button', { name: 'Export residue tour MP4' }).click();
  const movie = await download;
  console.log('MP4 download received; decoding frames.');
  expect(movie.suggestedFilename()).toBe('ribocode-residue-tour.mp4');
  if (process.env.PW_RESIDUE_TOUR_OUTPUT) await movie.saveAs(process.env.PW_RESIDUE_TOUR_OUTPUT);
  const bytes = await fs.readFile((await movie.path())!);
  expect(bytes.length).toBeGreaterThan(10000);
  expect(bytes.subarray(4, 8).toString()).toBe('ftyp');
  // Decode in a blank tab so the software-rendered app page cannot starve video loading.
  const decoder = await page.context().newPage();
  const video = await decoder.evaluate(async base64 => {
    const data = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }));
    try {
      const video = document.createElement('video');
      video.src = url;
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error('Cannot decode exported movie.'));
        setTimeout(() => reject(new Error('Timed out loading exported movie.')), 15000);
      });
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d')!;
      async function sample(time: number) {
        if (time) {
          video.currentTime = time;
          await new Promise<void>((resolve, reject) => {
            video.onseeked = () => resolve();
            video.onerror = () => reject(new Error('Cannot seek exported movie.'));
            setTimeout(() => reject(new Error(`Timed out seeking exported movie to ${time}.`)), 15000);
          });
        }
        context.drawImage(video, 0, 0);
        return context.getImageData(0, 32, canvas.width, canvas.height - 32).data;
      }
      const frames = [await sample(0), await sample(5), await sample(13)];
      const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray, start: number, end: number) => {
        let total = 0;
        for (let y = 0; y < 360; y++) for (let x = start; x < end; x++) {
          const i = (y * 720 + x) * 4;
          total += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        }
        return total;
      };
      return { duration: video.duration, width: video.videoWidth, height: video.videoHeight,
        cuLeft: difference(frames[0], frames[1], 0, 360), cuRight: difference(frames[0], frames[1], 360, 720),
        cpLeft: difference(frames[1], frames[2], 0, 360), cpRight: difference(frames[1], frames[2], 360, 720) };
    } finally { URL.revokeObjectURL(url); }
  }, bytes.toString('base64'));
  await decoder.close();
  expect(video.duration).toBeCloseTo(20, 1);
  expect([video.width, video.height]).toEqual([720, 392]);
  expect(Math.min(video.cuLeft, video.cuRight, video.cpLeft, video.cpRight)).toBeGreaterThan(10000);
  expect(await state()).toEqual(before);
});
