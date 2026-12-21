import { expect, test } from '@playwright/test';
import path from 'path';

test('one-sided inspection visits both chains during flight and is removed when stopped', async ({ page }) => {
  test.setTimeout(360000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  await page.setInputFiles('#viewer-column-A-alignedto-file-input', path.resolve('data/input/6XU6.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU6/i })).toBeVisible({ timeout: 120000 });
  await page.setInputFiles('#viewer-column-B-aligned-file-input', path.resolve('data/input/6xu8.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU8/i })).toBeVisible({ timeout: 120000 });
  for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
    const prefix = `viewer-column-${viewer}-${mode}`;
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#${prefix}-chain-controls-toggle-btn`);
    await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId(`viewer-column-${viewer}-chain-table-row-CU`).click();
    await page.click(`#${prefix}-select-chain2-controls-toggle-btn`);
    await page.getByTestId(`${prefix}-chain2-chain-table-row-CP`).click();
    for (const suffix of ['', '2']) {
      await page.click(`#${prefix}-residue${suffix}-controls-toggle-btn`);
      await expect.poll(() => page.locator(`#${prefix}-residue${suffix}-select option`).count()).toBeGreaterThan(1);
      await page.click(`#${prefix}-residue${suffix}-select-all-btn`);
    }
  }
  await page.click('#viewer-column-B-aligned-inspect-residue-btn');
  const inspection = () => page.evaluate(() => (window as any).__ribocodeTestApi.getMovieInspectionState());
  await expect.poll(async () => (await inspection())[1].focusDetail.length, { timeout: 120000 }).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Movie', exact: true }).click();
  for (const stop of [1, 2]) {
    await page.getByLabel(`Stop ${stop}: Orbit horizontal`).uncheck();
    await page.getByLabel(`Stop ${stop}: Orbit vertical`).uncheck();
    await page.getByLabel(`Stop ${stop} duration (seconds)`).selectOption('24');
    await page.getByLabel(`Stop ${stop}: Visit selected residues during flight`).check();
    const select = page.getByRole('group', { name: `Stop ${stop}: AlignedTo inspection residues` }).getByLabel('Select residues');
    const options = await select.locator('option').all();
    await select.selectOption(await options[Math.floor(options.length / 2)].getAttribute('value') as string);
    await expect(page.getByLabel(`Stop ${stop} inspection itinerary`).getByText(/\(unmatched\)/)).toHaveCount(1);
  }
  await expect(page.getByText(/Total duration: 68 seconds/)).toBeVisible();
  const before = await inspection();
  expect(before.every((entry: any) => entry.detail.length === 0)).toBe(true);
  await page.evaluate(() => {
    const captures: Record<string, unknown> = {};
    (window as any).__movieVisitCaptures = captures;
    new MutationObserver(() => {
      const status = [...document.querySelectorAll('[role="status"]')].map(element => element.textContent ?? '');
      for (const chain of ['CU', 'CP']) {
        if (captures[chain] || !status.some(text => text.includes(`Tour: ${chain} `) && text.includes('Inspecting: No matched'))) continue;
        captures[chain] = {
          state: (window as any).__ribocodeTestApi.getMovieInspectionState(),
          transforms: (window as any).__ribocodeTestApi.getAlignedRepresentationTransforms(),
        };
        if (chain === 'CP') [...document.querySelectorAll('button')].find(button => button.textContent === 'Pause')?.click();
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByRole('button', { name: 'Preview residue tour' }).click();
  await expect(page.getByLabel('Residue tour alignment reports').locator('li')).toHaveCount(2, { timeout: 120000 });
  await page.waitForFunction(() => !!(window as any).__movieVisitCaptures.CP, undefined, { timeout: 120000 });
  const captures = await page.evaluate(() => (window as any).__movieVisitCaptures);
  const first = captures.CU;
  const during = first.state;
  expect(during[0].detail.some((detail: any) => detail.visible)).toBe(true);
  expect(during[1].detail).toHaveLength(0);
  expect(during.map((entry: any) => entry.focusLabel)).toEqual(before.map((entry: any) => entry.focusLabel));
  expect(during[1].focusDetail.every((detail: any) => JSON.stringify(detail.transform) === JSON.stringify(first.transforms[1][0]))).toBe(true);
  const second = captures.CP.state;
  expect(second[0].detail.some((detail: any) => detail.visible)).toBe(true);
  expect(second[1].detail).toHaveLength(0);
  await page.getByRole('button', { name: 'Stop', exact: true }).dispatchEvent('click');
  await expect(page.getByText('Preview stopped.')).toBeVisible({ timeout: 120000 });
  expect(await inspection()).toEqual(before);
  await expect(page.locator('#viewer-column-B-aligned-inspect-residue-btn')).toHaveAttribute('aria-pressed', 'true');
});

test('pairs selected alanines in real CU and CP chains during preview', async ({ page }) => {
  test.setTimeout(480000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  for (const [viewer, mode, file, name] of [
    ['A', 'alignedto', '6XU6.cif', '6XU6'], ['B', 'aligned', '6xu8.cif', '6XU8'],
  ] as const) {
    const prefix = `viewer-column-${viewer}-${mode}`;
    await page.setInputFiles(`#${prefix}-file-input`, path.resolve('data/input', file));
    await expect(page.getByRole('button', { name: new RegExp(`Hide ${name}`, 'i') })).toBeVisible({ timeout: 120000 });
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#${prefix}-chain-controls-toggle-btn`);
    await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId(`viewer-column-${viewer}-chain-table-row-CU`).click();
    await page.click(`#${prefix}-select-chain2-controls-toggle-btn`);
    await page.getByTestId(`${prefix}-chain2-chain-table-row-CP`).click();
    for (const suffix of ['', '2']) {
      await page.click(`#${prefix}-residue${suffix}-controls-toggle-btn`);
      await expect.poll(() => page.locator(`#${prefix}-residue${suffix}-select option`).count()).toBeGreaterThan(1);
      await page.click(`#${prefix}-residue${suffix}-select-all-btn`);
    }
  }
  await page.getByRole('button', { name: 'Movie', exact: true }).click();
  for (const stop of [1, 2]) {
    await page.getByLabel(`Stop ${stop}: Orbit horizontal`).uncheck();
    await page.getByLabel(`Stop ${stop}: Orbit vertical`).uncheck();
    await page.getByLabel(`Stop ${stop} duration (seconds)`).selectOption('24');
    await page.getByLabel(`Stop ${stop}: Visit selected residues during flight`).check();
    for (const side of ['AlignedTo', 'Aligned']) {
      await page.getByRole('button', { name: `Stop ${stop}: ${side} inspection residues: Select ALA` }).click();
    }
  }
  const cu = page.getByLabel('Stop 1 inspection itinerary');
  const cp = page.getByLabel('Stop 2 inspection itinerary');
  await expect(cu.getByText(/\(corresponding\)/)).toHaveCount(2);
  await expect(cu.getByText(/\(unmatched\)/)).toHaveCount(6);
  await expect(cp.getByText(/\(corresponding\)/)).toHaveCount(17);
  await expect(cp.getByText(/\(unmatched\)/)).toHaveCount(0);
  await expect(page.getByText(/Total duration: 252 seconds/)).toBeVisible();
  await page.evaluate(() => {
    (window as any).__pairedChain = '';
    new MutationObserver(() => {
      const chain = (window as any).__pairedChain as string;
      if (!chain || (window as any).__pairedCapture) return;
      const status = [...document.querySelectorAll('[role="status"]')].some(element =>
        element.textContent?.includes(`Tour: ${chain} `) && element.textContent?.includes(`Inspecting: ${chain} `));
      if (!status) return;
      (window as any).__pairedCapture = (window as any).__ribocodeTestApi.getMovieInspectionState();
      [...document.querySelectorAll('button')].find(button => button.textContent === 'Pause')?.click();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  for (const chain of ['CU', 'CP']) {
    if (chain === 'CP') await page.getByLabel('Stop 1: Visit selected residues during flight').uncheck();
    await page.evaluate(chainId => {
      (window as any).__pairedChain = chainId;
      (window as any).__pairedCapture = null;
    }, chain);
    await page.getByRole('button', { name: 'Preview residue tour' }).click();
    await page.waitForFunction(() => !!(window as any).__pairedCapture, undefined, { timeout: 120000 });
    const state = await page.evaluate(() => (window as any).__pairedCapture);
    expect(state.every((entry: any) => entry.detail.some((detail: any) => detail.visible))).toBe(true);
    await page.getByRole('button', { name: 'Stop', exact: true }).dispatchEvent('click');
    await expect(page.getByText('Preview stopped.')).toBeVisible({ timeout: 120000 });
    await expect.poll(() => page.evaluate(() => (window as any).__ribocodeTestApi.getMovieInspectionState().map((entry: any) => entry.detail.length))).toEqual([0, 0]);
  }
});

test('exports a movie containing unmatched inspection visits for both chains and datasets', async ({ page }) => {
  test.setTimeout(480000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  const fixture = path.resolve('e2e/fixtures/movie-inspection.cif');
  for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
    const prefix = `viewer-column-${viewer}-${mode}`;
    await page.setInputFiles(`#${prefix}-file-input`, fixture);
    await expect(page.locator(`#viewer-column-${viewer}`).getByRole('button', { name: /Hide movie_inspection/i })).toBeVisible({ timeout: 60000 });
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#${prefix}-chain-controls-toggle-btn`);
    await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId(`viewer-column-${viewer}-chain-table-row-A`).click();
    await page.click(`#${prefix}-select-chain2-controls-toggle-btn`);
    await page.getByTestId(`${prefix}-chain2-chain-table-row-B`).click();
    for (const suffix of ['', '2']) {
      await page.click(`#${prefix}-residue${suffix}-controls-toggle-btn`);
      await expect.poll(() => page.locator(`#${prefix}-residue${suffix}-select option`).count()).toBeGreaterThan(1);
      await page.click(`#${prefix}-residue${suffix}-select-all-btn`);
    }
  }
  await page.getByRole('button', { name: 'Movie', exact: true }).click();
  for (const stop of [1, 2]) {
    await page.getByLabel(`Stop ${stop}: Orbit horizontal`).uncheck();
    await page.getByLabel(`Stop ${stop}: Orbit vertical`).uncheck();
    await page.getByLabel(`Stop ${stop} duration (seconds)`).selectOption('24');
    await page.getByLabel(`Stop ${stop}: Visit selected residues during flight`).check();
    await page.getByRole('group', { name: `Stop ${stop}: AlignedTo inspection residues` }).getByLabel('Select residues').selectOption('1');
    await page.getByRole('group', { name: `Stop ${stop}: Aligned inspection residues` }).getByLabel('Select residues').selectOption('2');
    if (stop === 1) await page.getByLabel('Stop 1: Inspection orbit horizontal').check();
    await expect(page.getByLabel(`Stop ${stop} inspection itinerary`).getByText(/\(unmatched\)/)).toHaveCount(2);
  }
  await expect(page.getByText(/Total duration: 92 seconds/)).toBeVisible();
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as any).__movieInspectionFrames = seen;
    new MutationObserver(() => {
      if (document.body.textContent?.includes('Rendering frame')) {
        const state = (window as any).__ribocodeTestApi.getMovieInspectionState();
        seen.push(state.map((entry: any) => entry.detail.map((detail: any) => detail.visible ? '1' : '0').join('')).join('/'));
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const download = page.waitForEvent('download', { timeout: 420000 });
  await page.getByRole('button', { name: 'Export residue tour MP4' }).click();
  await expect(page.getByLabel('Residue tour alignment reports').locator('li')).toHaveCount(2, { timeout: 60000 });
  const movie = await download;
  expect(movie.suggestedFilename()).toBe('ribocode-residue-tour.mp4');
  expect(await movie.failure()).toBeNull();
  const seen = await page.evaluate(() => (window as any).__movieInspectionFrames as string[]);
  expect(seen.some(pattern => pattern.split('/')[0].includes('1') && !pattern.split('/')[1].includes('1'))).toBe(true);
  expect(seen.some(pattern => !pattern.split('/')[0].includes('1') && pattern.split('/')[1].includes('1'))).toBe(true);
  expect(seen.some(pattern => !pattern.includes('1'))).toBe(true);
  await expect(page.getByText('Movie rendered. Your download should start shortly.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__ribocodeTestApi.getMovieInspectionState().map((entry: any) => entry.detail.length))).toEqual([0, 0]);
});

test('selects a residue type and previews corresponding residues together', async ({ page }) => {
  test.setTimeout(240000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  const fixture = path.resolve('e2e/fixtures/movie-inspection-paired.cif');
  for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
    const prefix = `viewer-column-${viewer}-${mode}`;
    await page.setInputFiles(`#${prefix}-file-input`, fixture);
    await expect(page.locator(`#viewer-column-${viewer}`).getByRole('button', { name: /Hide movie_inspection_paired/i })).toBeVisible({ timeout: 60000 });
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#${prefix}-chain-controls-toggle-btn`);
    await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId(`viewer-column-${viewer}-chain-table-row-A`).click();
    await page.click(`#${prefix}-residue-controls-toggle-btn`);
    await expect.poll(() => page.locator(`#${prefix}-residue-select option`).count()).toBe(12);
    await page.click(`#${prefix}-residue-select-all-btn`);
  }
  await page.getByRole('button', { name: 'Movie', exact: true }).click();
  await page.getByLabel('Stop 1: Orbit horizontal').uncheck();
  await page.getByLabel('Stop 1: Orbit vertical').uncheck();
  await page.getByLabel('Stop 1 duration (seconds)').selectOption('24');
  await page.getByLabel('Stop 1: Visit selected residues during flight').check();
  for (const side of ['AlignedTo', 'Aligned']) {
    await page.getByRole('button', { name: `Stop 1: ${side} inspection residues: Select GLY` }).click();
  }
  await expect(page.getByLabel('Stop 1 inspection itinerary').getByText(/\(corresponding\)/)).toHaveCount(6);
  await expect(page.getByText(/Total duration: 76 seconds/)).toBeVisible();
  await page.evaluate(() => {
    new MutationObserver(() => {
      if ((window as any).__pairedVisit) return;
      const inspecting = [...document.querySelectorAll('[role="status"]')].some(element =>
        element.textContent?.includes('Tour: A ') && element.textContent?.includes('Inspecting: A '));
      if (!inspecting) return;
      (window as any).__pairedVisit = (window as any).__ribocodeTestApi.getMovieInspectionState();
      [...document.querySelectorAll('button')].find(button => button.textContent === 'Pause')?.click();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByRole('button', { name: 'Preview residue tour' }).click();
  await page.waitForFunction(() => !!(window as any).__pairedVisit, undefined, { timeout: 120000 });
  const during = await page.evaluate(() => (window as any).__pairedVisit);
  expect(during.every((entry: any) => entry.detail.some((detail: any) => detail.visible))).toBe(true);
  await page.getByRole('button', { name: 'Stop', exact: true }).dispatchEvent('click');
  await expect(page.getByText('Preview stopped.')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => page.evaluate(() => (window as any).__ribocodeTestApi.getMovieInspectionState().map((entry: any) => entry.detail.length))).toEqual([0, 0]);
});

test('inspection orbits and paused camera interaction preserve sync changes', async ({ page }) => {
    test.setTimeout(240000);
    await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
    await page.goto('/');
    const fixture = path.resolve('e2e/fixtures/movie-inspection-paired.cif');
    for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
      const prefix = `viewer-column-${viewer}-${mode}`;
      await page.setInputFiles(`#${prefix}-file-input`, fixture);
      await expect(page.locator(`#viewer-column-${viewer}`).getByRole('button', { name: /Hide movie_inspection_paired/i })).toBeVisible({ timeout: 60000 });
      await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
      await page.click(`#${prefix}-chain-controls-toggle-btn`);
      await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
      await page.getByTestId(`viewer-column-${viewer}-chain-table-row-A`).click();
      await page.click(`#${prefix}-residue-controls-toggle-btn`);
      await expect.poll(() => page.locator(`#${prefix}-residue-select option`).count()).toBe(12);
      await page.click(`#${prefix}-residue-select-all-btn`);
    }
    await page.getByRole('button', { name: 'Movie', exact: true }).click();
    await page.getByLabel('Stop 1: Orbit horizontal').uncheck();
    await page.getByLabel('Stop 1: Orbit vertical').uncheck();
    await page.getByLabel('Stop 1 duration (seconds)').selectOption('24');
    await page.getByLabel('Stop 1: Visit selected residues during flight').check();
    for (const side of ['AlignedTo', 'Aligned']) {
      await page.getByRole('group', { name: `Stop 1: ${side} inspection residues` }).getByLabel('Select residues').selectOption('1');
    }
    await page.getByLabel('Stop 1: Inspection orbit horizontal').check();
    await page.getByLabel('Stop 1: Inspection orbit vertical').check();
    await expect(page.getByText(/Total duration: 44 seconds/)).toBeVisible();
    await page.evaluate(() => {
      new MutationObserver(() => {
        if ((window as any).__pausedAtOrbit) return;
        if (![...document.querySelectorAll('[role="status"]')].some(element => element.textContent?.includes('Inspecting horizontally'))) return;
        (window as any).__pausedAtOrbit = true;
        [...document.querySelectorAll('button')].find(button => button.textContent === 'Pause')?.click();
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await page.getByRole('button', { name: 'Preview residue tour' }).click();
    await page.waitForFunction(() => !!(window as any).__pausedAtOrbit, undefined, { timeout: 120000 });
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    expect(await page.getByRole('button', { name: 'Movie', exact: true }).evaluate(button => {
      const rect = button.getBoundingClientRect();
      return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === button;
    })).toBe(false);
    const sync = page.getByRole('button', { name: 'Sync', exact: true });
    await expect(sync).toHaveAttribute('aria-pressed', 'false');
    await sync.click();
    await expect(sync).toHaveAttribute('aria-pressed', 'true');
    const camera = () => page.evaluate(() => (window as any).__ribocodeTestApi.getRawCameraSnapshots());
    const before = await camera();
    const canvas = page.locator('#viewer-column-A-molstar-container canvas').first();
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (!box) throw new Error('Viewer canvas is unavailable.');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 20, { steps: 10 });
    await page.mouse.up();
    await expect.poll(async () => JSON.stringify((await camera()).viewerA.position)).not.toBe(JSON.stringify(before.viewerA.position));
    await expect.poll(async () => JSON.stringify((await camera()).viewerB.position)).not.toBe(JSON.stringify(before.viewerB.position));
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 15000 });
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(page.getByText('Preview stopped.')).toBeVisible({ timeout: 30000 });
    await expect(sync).toHaveAttribute('aria-pressed', 'true');
});
