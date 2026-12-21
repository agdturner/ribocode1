import { expect, test } from '@playwright/test';
import path from 'node:path';

test('sequence selections can be added to the existing movie inspection stop', async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(() => { (window as any).__RIBOCODE_E2E__ = true; });
    await page.goto('/');
    for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
        const prefix = `viewer-column-${viewer}-${mode}`;
        await page.setInputFiles(`#${prefix}-file-input`, path.resolve('e2e/fixtures/movie-inspection-paired.cif'));
        await expect(page.locator(`#viewer-column-${viewer}`).getByRole('button', { name: /Hide movie_inspection_paired/i })).toBeVisible({ timeout: 60000 });
        await page.click(`#viewer-column-${viewer}-select-zoom-controls-toggle-btn`);
        await page.click(`#${prefix}-chain-controls-toggle-btn`);
        await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
        await page.getByTestId(`viewer-column-${viewer}-chain-table-row-A`).click();
    }
    await page.getByRole('button', { name: 'Compare sequences' }).click();
    const panel = page.getByRole('region', { name: 'Compare sequences' });
    const first = panel.getByRole('button', { name: /^AlignedTo Column 1:/ });
    const third = panel.getByRole('button', { name: /^Aligned Column 3:/ });
    await first.click();
    await third.click({ modifiers: ['Shift'] });
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(third).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.getByText('Selected: 3 matches, 0 substitutions, 0 gaps, 0 unknowns.')).toBeVisible();
    await page.click('#viewer-column-A-alignedto-residue-controls-toggle-btn');
    await expect.poll(() => page.locator('#viewer-column-A-alignedto-residue-select option').count()).toBeGreaterThan(1);
    await page.selectOption('#viewer-column-A-alignedto-residue-select', ['1']);
    const add = panel.getByRole('button', { name: 'Add selected residues to movie inspection' });
    await add.click();
    await expect(panel.getByText(/Select these residues in the corresponding Residue Controls first/)).toBeVisible();
    for (const [viewer, mode] of [['A', 'alignedto'], ['B', 'aligned']] as const) {
        const prefix = `viewer-column-${viewer}-${mode}`;
        if (viewer === 'B') await page.click(`#${prefix}-residue-controls-toggle-btn`);
        await expect.poll(() => page.locator(`#${prefix}-residue-select option`).count()).toBeGreaterThan(1);
        await page.click(`#${prefix}-residue-select-all-btn`);
    }
    await add.click();
    await expect(panel.getByText(/Added to movie inspection/)).toBeVisible();
    await expect(page.getByLabel('Stop 1: Visit selected residues during flight')).toBeChecked();
    const itinerary = page.getByLabel('Stop 1 inspection itinerary');
    await expect(itinerary.locator('li')).toHaveCount(3);
    await expect(itinerary).toContainText('A 1 / A 1');
    await page.getByLabel('Stop 1: Inspection orbit horizontal').check();
    await first.click();
    await panel.getByRole('button', { name: /^AlignedTo Column 2:/ }).click();
    await third.click();
    await panel.getByRole('button', { name: /^AlignedTo Column 4:/ }).click();
    await add.click();
    await expect(itinerary.locator('li')).toHaveCount(4);
    await expect(page.getByLabel('Stop 1: Inspection orbit horizontal')).toBeChecked();
    await page.getByRole('button', { name: 'Movie', exact: true }).click();
    await page.getByRole('button', { name: 'Movie', exact: true }).click();
    await expect(page.getByLabel('Stop 1 inspection itinerary').locator('li')).toHaveCount(4);
    await panel.getByRole('button', { name: 'Clear comparison selection' }).click();
    await expect(page.getByLabel('Stop 1 inspection itinerary').locator('li')).toHaveCount(4);
});
