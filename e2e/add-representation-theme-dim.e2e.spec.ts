import { test, expect } from '@playwright/test';
import path from 'path';

// Regression for https://github.com/ribocode-slola/ribocode1/issues/203.
test('an added representation uses the selected residue theme and dims unselected chains', async ({ page }) => {
  test.setTimeout(300000);
  await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
  await page.goto('/');
  await page.setInputFiles('#viewer-column-A-alignedto-file-input', path.resolve('data/input/6XU6.cif'));
  await expect(page.getByRole('button', { name: /Hide 6XU6/i })).toBeVisible({ timeout: 120000 });

  const prefix = 'viewer-column-A-alignedto';
  await page.click('#viewer-column-A-select-zoom-controls-toggle-btn');
  await page.click(`#${prefix}-chain-controls-toggle-btn`);
  await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
  await page.getByTestId('viewer-column-A-chain-table-row-CU').click();
  await page.click(`#${prefix}-visibility-controls-toggle-btn`);
  await page.click(`#${prefix}-dim-unselected-toggle-btn`);
  await page.click(`#${prefix}-representation-controls-toggle-btn`);
  await page.selectOption(`#${prefix}-color-mode-select`, 'residue-type');

  const themes = () => page.evaluate(() => (window as any).__ribocodeTestApi.getRepresentationThemeStates('AlignedTo', 'A'));
  const transparency = (ref?: string) => page.evaluate(r => (window as any).__ribocodeTestApi.getChainTransparency('A', 'AlignedTo', 'CP', undefined, r), ref);
  await expect.poll(() => transparency(), { timeout: 60000 }).toEqual(expect.objectContaining({ layers: [expect.objectContaining({ value: 0.95 })] }));
  const before = new Set((await themes()).map((rep: { repRef: string }) => rep.repRef));

  await page.click(`#${prefix}-add-representation-btn`);
  await expect.poll(async () => (await themes()).length, { timeout: 60000 }).toBe(before.size + 1);
  const added = (await themes()).find((rep: { repRef: string }) => !before.has(rep.repRef));
  await expect.poll(async () => (await themes()).find((rep: { repRef: string }) => rep.repRef === added.repRef), { timeout: 60000 })
    .toEqual(expect.objectContaining({
      colorThemeName: 'AlignedTo-default-residue-colors',
      activeThemeKind: 'residue-type',
    }));
  await expect.poll(() => transparency(added.repRef), { timeout: 60000 }).toEqual(expect.objectContaining({
    layers: [expect.objectContaining({ value: 0.95 })],
  }));
});
