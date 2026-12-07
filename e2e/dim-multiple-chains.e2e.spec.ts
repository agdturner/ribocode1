import { test, expect, type Page } from '@playwright/test';
import path from 'path';

async function selectSlot(page: Page, viewer: 'A' | 'B', mode: 'alignedto' | 'aligned', slot: number) {
  const prefix = `viewer-column-${viewer}-${mode}`;
  await page.click(`#${prefix}-select-chain${slot === 1 ? '' : slot}-controls-toggle-btn`);
  const rowPrefix = slot === 1
    ? `viewer-column-${viewer}-chain-table-row-`
    : `${prefix}-chain${slot}-chain-table-row-`;
  const rows = page.locator(`[data-testid^="${rowPrefix}"]`);
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  const id = (await rows.first().getAttribute('data-testid'))!.slice(rowPrefix.length);
  await rows.first().click();
  return id;
}

test('dim unselected excludes every selected chain in each dataset and viewer', async ({ page }) => {
  test.setTimeout(600000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  await page.setInputFiles('#viewer-column-A-alignedto-file-input', path.resolve('data/input/6XU6.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU6/i })).toBeVisible({ timeout: 120000 });
  await page.setInputFiles('#viewer-column-B-aligned-file-input', path.resolve('data/input/6xu8.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU8/i })).toBeVisible({ timeout: 120000 });

  const selections: Record<string, string[]> = {};
  const unselected: Record<string, string> = {};
  for (const [viewer, mode, key] of [['A', 'alignedto', 'AlignedTo'], ['B', 'aligned', 'Aligned']] as const) {
    await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
    await page.click(`#viewer-column-${viewer}-${mode}-chain-controls-toggle-btn`);
    selections[key] = [];
    for (const slot of [1, 2, 3, 4]) selections[key].push(await selectSlot(page, viewer, mode, slot));
    await page.click(`#viewer-column-${viewer}-${mode}-select-chain5-controls-toggle-btn`);
    const rowPrefix = `viewer-column-${viewer}-${mode}-chain5-chain-table-row-`;
    const first = page.locator(`[data-testid^="${rowPrefix}"]`).first();
    await expect(first).toBeVisible({ timeout: 30000 });
    unselected[key] = (await first.getAttribute('data-testid'))!.slice(rowPrefix.length);
    await page.click(`#viewer-column-${viewer}-${mode}-visibility-controls-toggle-btn`);
    await page.click(`#viewer-column-${viewer}-${mode}-dim-unselected-toggle-btn`);
  }

  async function counts(viewer: 'A' | 'B', mode: 'AlignedTo' | 'Aligned', chain: string, residues?: string[]) {
    return page.evaluate(({ viewer, mode, chain, residues }) =>
      (window as any).__ribocodeTestApi.getChainOverpaintCounts(viewer, mode, chain, residues), { viewer, mode, chain, residues });
  }
  async function transparency(viewer: 'A' | 'B', mode: 'AlignedTo' | 'Aligned', chain: string, residues?: string[]) {
    return page.evaluate(({ viewer, mode, chain, residues }) =>
      (window as any).__ribocodeTestApi.getChainTransparency(viewer, mode, chain, residues), { viewer, mode, chain, residues });
  }

  for (const mode of ['AlignedTo', 'Aligned'] as const) {
    const chosen = selections[mode];
    for (const viewer of ['A', 'B'] as const) {
      await expect.poll(async () => {
        const result = await counts(viewer, mode, unselected[mode]);
        return result && result.total > 0 && result.painted === result.total;
      }, { timeout: 60000 }).toBe(true);
      for (const chain of chosen) {
        await expect.poll(async () => counts(viewer, mode, chain), { timeout: 60000 })
          .toEqual(expect.objectContaining({ total: expect.any(Number), painted: 0 }));
        expect((await counts(viewer, mode, chain)).total).toBeGreaterThan(0);
        await expect.poll(async () => (await transparency(viewer, mode, chain))?.layers, { timeout: 60000 }).toEqual([]);
      }
      await expect.poll(async () => {
        const result = await transparency(viewer, mode, unselected[mode]);
        return result?.total > 0 && result.layers.length === 1
          && result.layers[0].count === result.total && Math.abs(result.layers[0].value - 0.55) < 0.0001;
      }, { timeout: 60000 }).toBe(true);
    }
  }

  const selectedResidues: string[] = [];
  for (const slot of [1, 2]) {
    const suffix = slot === 1 ? '' : String(slot);
    await page.click(`#viewer-column-A-alignedto-residue${suffix}-controls-toggle-btn`);
    const select = page.locator(`#viewer-column-A-alignedto-residue${suffix}-select`);
    await expect.poll(() => select.locator('option').count(), { timeout: 30000 }).toBeGreaterThan(1);
    const residue = (await select.locator('option').first().getAttribute('value'))!;
    selectedResidues.push(residue);
    await select.selectOption([residue]);
  }
  await page.click('#viewer-column-A-alignedto-representation-controls-toggle-btn');
  await page.selectOption('#viewer-column-A-alignedto-color-mode-select', 'residue-type');
  for (const viewer of ['A', 'B'] as const) {
    for (const index of [0, 1]) {
      const chain = selections.AlignedTo[index];
      await expect.poll(async () => {
        const all = await counts(viewer, 'AlignedTo', chain);
        const selected = await counts(viewer, 'AlignedTo', chain, [selectedResidues[index]]);
        const selectedTransparency = await transparency(viewer, 'AlignedTo', chain, [selectedResidues[index]]);
        const allTransparency = await transparency(viewer, 'AlignedTo', chain);
        return !!all && !!selected && !!selectedTransparency && !!allTransparency
          && selected.total > 0 && selected.painted === 0 && selectedTransparency.layers.length === 0
          && all.painted > 0 && all.painted < all.total && allTransparency.layers.length === 1
          && allTransparency.layers[0].count === all.total - selected.total;
      }, { timeout: 60000 }).toBe(true);
    }
  }
  await page.selectOption('#viewer-column-A-alignedto-color-mode-select', 'chain');

  const screenshots: Buffer[] = [];
  for (const value of [0, 100, 25]) {
    await page.locator('#viewer-column-A-alignedto-dim-unselected-strength').fill(String(value));
    for (const viewer of ['A', 'B'] as const) {
      await expect.poll(async () => {
        const result = await transparency(viewer, 'AlignedTo', unselected.AlignedTo);
        return result?.layers[0]?.value;
      }, { timeout: 60000 }).toBeCloseTo(1 - value / 100, 5);
    }
    if (value !== 25) {
      await page.waitForTimeout(500);
      screenshots.push(await page.locator('#viewer-column-A-molstar-container canvas').first().screenshot());
    }
  }
  expect(screenshots[0].equals(screenshots[1])).toBe(false);

  // The opacity box steps by 5% with the keyboard arrows.
  const opacity = page.locator('#viewer-column-A-alignedto-dim-unselected-strength');
  await opacity.press('ArrowUp');
  await expect(opacity).toHaveValue('30');
  for (const viewer of ['A', 'B'] as const) {
    await expect.poll(async () => (await transparency(viewer, 'AlignedTo', unselected.AlignedTo))?.layers[0]?.value,
      { timeout: 60000 }).toBeCloseTo(0.7, 5);
  }

  for (const [viewer, mode, key] of [['A', 'alignedto', 'AlignedTo'], ['B', 'aligned', 'Aligned']] as const) {
    const removed = selections[key][3];
    await page.click(`#viewer-column-${viewer}-${mode}-clear-chain4-selection-btn`);
    for (const copy of ['A', 'B'] as const) {
      await expect.poll(async () => {
        const result = await counts(copy, key, removed);
        return result && result.total > 0 && result.painted === result.total;
      }, { timeout: 60000 }).toBe(true);
    }
    await page.click(`#viewer-column-${viewer}-${mode}-dim-unselected-toggle-btn`);
    for (const copy of ['A', 'B'] as const) {
      await expect.poll(async () => (await counts(copy, key, removed))?.painted, { timeout: 60000 }).toBe(0);
      await expect.poll(async () => (await transparency(copy, key, removed))?.layers, { timeout: 60000 }).toEqual([]);
    }
  }
  const nativeChain = selections.AlignedTo[0];
  await page.evaluate(async chain => {
    await (window as any).__ribocodeTestApi.setNativeChainTransparency('A', 'AlignedTo', chain, 0.3);
  }, nativeChain);
  const nativeTransparency = async () => (await transparency('A', 'AlignedTo', nativeChain))?.layers[0]?.value;
  await expect.poll(nativeTransparency, { timeout: 60000 }).toBeCloseTo(0.3, 5);
  await page.click('#viewer-column-A-alignedto-dim-unselected-toggle-btn');
  await expect.poll(nativeTransparency, { timeout: 60000 }).toBeCloseTo(0.3, 5);
  await expect.poll(async () => (await transparency('A', 'AlignedTo', unselected.AlignedTo))?.layers[0]?.value,
    { timeout: 60000 }).toBeCloseTo(0.7, 5);
  await page.click('#viewer-column-A-alignedto-dim-unselected-toggle-btn');
  await expect.poll(nativeTransparency, { timeout: 60000 }).toBeCloseTo(0.3, 5);
  await expect.poll(async () => (await transparency('A', 'AlignedTo', unselected.AlignedTo))?.layers,
    { timeout: 60000 }).toEqual([]);
});
