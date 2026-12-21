import { expect, test } from '@playwright/test';
import path from 'path';

test('compares real CU and CP chains and clears only comparison highlights', async ({ page }) => {
  test.setTimeout(360000);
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
  }
  await page.click('#viewer-column-A-alignedto-residue-controls-toggle-btn');
  await expect.poll(() => page.locator('#viewer-column-A-alignedto-residue-select option').count()).toBeGreaterThan(1);
  await page.click('#viewer-column-A-alignedto-residue-select-all-btn');
  const normalHighlight = page.locator('#viewer-column-A-alignedto-highlight-residue-btn');
  await normalHighlight.click();
  await expect(normalHighlight).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Compare sequences' }).click();
  const panel = page.getByRole('region', { name: 'Compare sequences' });
  await expect(panel.getByText(/Identity: 55\/95 \(57.9%\)/)).toBeVisible();
  await expect(panel.getByLabel('Sequence alignment')).toBeVisible();
  const stretches = panel.getByLabel('Matching stretches');
  await stretches.getByRole('button').first().click();
  const highlights = () => page.evaluate(() => (window as any).__ribocodeTestApi.getSequenceComparisonHighlights());
  await expect.poll(async () => (await highlights()).map((entries: unknown[]) => entries.length), { timeout: 30000 }).toEqual([1, 1]);
  expect((await highlights()).every((entries: Array<{ visible: boolean }>) => entries[0].visible)).toBe(true);
  const alignedTransforms = await page.evaluate(() => (window as any).__ribocodeTestApi.getAlignedRepresentationTransforms());
  expect((await highlights())[1][0].transform).toEqual(alignedTransforms[1][0]);
  expect((await highlights()).map((entries: Array<{ coordinateError: number | null }>) => entries[0].coordinateError)).toEqual([0, 0]);
  const alignButton = page.locator('#generalcontrols-realign-btn');
  await expect(alignButton).toBeEnabled();
  await alignButton.click();
  await page.waitForFunction(() => Number.isFinite((window as any).__ribocodeTestApi.getLastRealignMetrics()?.chain?.rmsd), null, { timeout: 60000 });
  await expect.poll(async () => (await highlights()).map((entries: Array<{ coordinateError: number | null }>) => entries[0]?.coordinateError), { timeout: 30000 }).toEqual([0, 0]);
  await panel.getByRole('button', { name: 'Clear comparison highlight' }).click();
  await expect.poll(async () => (await highlights()).map((entries: unknown[]) => entries.length)).toEqual([0, 0]);
  await expect(normalHighlight).toHaveAttribute('aria-pressed', 'true');
  await stretches.getByRole('button').first().click();
  await expect.poll(async () => (await highlights()).map((entries: Array<{ coordinateError: number | null }>) => entries[0]?.coordinateError), { timeout: 30000 }).toEqual([0, 0]);
  for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
    const prefix = `viewer-column-${viewer}-${mode}`;
    await page.click(`#${prefix}-select-chain2-controls-toggle-btn`);
    await page.getByTestId(`${prefix}-chain2-chain-table-row-CP`).click();
  }
  await panel.getByLabel('Chain selection slot').selectOption('1');
  await expect(panel.getByText(/Identity: 185\/185 \(100.0%\)/)).toBeVisible();
  await panel.getByLabel('Matching stretches').getByRole('button').first().click();
  await expect.poll(async () => (await highlights()).map((entries: unknown[]) => entries.length), { timeout: 30000 }).toEqual([1, 1]);
  await page.getByRole('button', { name: 'Compare sequences' }).click();
  await expect.poll(async () => (await highlights()).map((entries: unknown[]) => entries.length), { timeout: 30000 }).toEqual([0, 0]);
  await expect(normalHighlight).toHaveAttribute('aria-pressed', 'true');
});
