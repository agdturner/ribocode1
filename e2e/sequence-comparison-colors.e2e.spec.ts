import { expect, test } from '@playwright/test';
import path from 'node:path';

test('comparison highlights follow each dataset inspection colours and live theme edits', async ({ page }) => {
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
        await page.click(`#${prefix}-representation-controls-toggle-btn`);
    }
    await page.click('#viewer-column-A-alignedto-inspect-chain-btn');
    await page.getByRole('button', { name: 'Compare sequences' }).click();
    const panel = page.getByRole('region', { name: 'Compare sequences' });
    await expect(panel.getByText(/Identity: 12\/12/)).toBeVisible();
    await panel.getByLabel('Matching stretches').getByRole('button').first().click();
    type Sample = { element: string; residue: string; color: number };
    const colors = (viewer: 'A' | 'B') => page.evaluate(viewer =>
        (window as any).__ribocodeTestApi.getInspectionColors(viewer, true) as Array<{ themeName: string; colors: Sample[] }>, viewer);
    await expect.poll(async () => [(await colors('A')).length, (await colors('B')).length]).toEqual([1, 1]);
    const before = await Promise.all([colors('A'), colors('B')]);
    expect(before.map(result => result[0].themeName)).toEqual(['ribocode-inspection', 'ribocode-inspection']);
    const nonCarbon = before.map(result => result[0].colors.filter(atom => atom.element !== 'C'));
    expect(nonCarbon.every(atoms => atoms.some(atom => atom.element === 'N') && atoms.some(atom => atom.element === 'O'))).toBe(true);

    for (const [viewer, mode, color] of [['A', 'alignedto', '123456'], ['B', 'aligned', 'fedcba']] as const) {
        const prefix = `viewer-column-${viewer}-${mode}`;
        await page.setInputFiles(`#${prefix}-chain-colours-file-input`, {
            name: `compare-${viewer}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`pdb_chain,color\nA,#${color}\n`),
        });
        await page.selectOption(`#${prefix}-chain-colour-theme-select`, { label: `compare-${viewer}` });
        await expect.poll(async () => (await colors(viewer))[0].colors.filter(atom => atom.element === 'C').map(atom => atom.color))
            .toEqual([Number.parseInt(color, 16), Number.parseInt(color, 16)]);
    }
    await page.fill('#viewer-column-A-alignedto-chain-color-A', '#345678');
    await page.click('#viewer-column-A-alignedto-chain-color-A-apply-btn');
    await expect.poll(async () => (await colors('A'))[0].colors.filter(atom => atom.element === 'C').map(atom => atom.color))
        .toEqual([0x345678, 0x345678]);
    await page.selectOption('#viewer-column-A-alignedto-color-mode-select', 'residue-type');
    await page.setInputFiles('#viewer-column-A-alignedto-residue-colours-file-input', {
        name: 'compare-residue.csv', mimeType: 'text/csv', buffer: Buffer.from('residue_type,color\nGLY,#ABCDEF\nALA,#654321\n'),
    });
    await page.selectOption('#viewer-column-A-alignedto-residue-colour-theme-select', { label: 'compare-residue' });
    await expect.poll(async () => (await colors('A'))[0].colors.filter(atom => atom.element === 'C').map(atom => atom.color))
        .toEqual([0xabcdef, 0x654321]);
    expect((await colors('B'))[0].colors.filter(atom => atom.element === 'C').map(atom => atom.color)).toEqual([0xfedcba, 0xfedcba]);
    expect((await Promise.all([colors('A'), colors('B')])).map(result => result[0].colors.filter(atom => atom.element !== 'C'))).toEqual(nonCarbon);
    await expect.poll(() => page.evaluate(() => (window as any).__ribocodeTestApi.getInspectionColors('A')
        .map((repr: { colors: Sample[] }) => repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))))
        .toEqual([[0xabcdef, 0x654321], [0xabcdef, 0x654321]]);
    await panel.getByRole('button', { name: 'Clear comparison selection' }).click();
    await expect.poll(async () => [(await colors('A')).length, (await colors('B')).length]).toEqual([0, 0]);
    expect(await page.evaluate(() => (window as any).__ribocodeTestApi.getInspectionColors('A').length)).toBe(2);
    await panel.getByLabel('Matching stretches').getByRole('button').first().click();
    await expect.poll(async () => (await colors('A'))[0]?.colors.filter(atom => atom.element === 'C').map(atom => atom.color))
        .toEqual([0xabcdef, 0x654321]);
});
