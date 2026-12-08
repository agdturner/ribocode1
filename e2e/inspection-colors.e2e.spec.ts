/**
 * Verify inspection carbon colours against live dataset themes.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT.
 * @version 1.0.0
 * @lastModified 2026-12-08
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { nativeClippingLaunchOptions } from './helpers/native-clipping';

test.use({ launchOptions: nativeClippingLaunchOptions });

test('inspection carbon follows chain and residue themes while other elements keep their colours', async ({ page }) => {
    test.setTimeout(120000);
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    await page.goto('/');
    const prefix = 'viewer-column-A-alignedto';
    await page.setInputFiles(`#${prefix}-file-input`, path.resolve('e2e/fixtures/inspection-colors.cif'));
    await expect(page.getByRole('button', { name: /Hide inspection/i })).toBeVisible({ timeout: 60000 });
    await page.click('#viewer-column-A-select-zoom-controls-toggle-btn');
    await page.click(`#${prefix}-chain-controls-toggle-btn`);
    await page.click(`#${prefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId('viewer-column-A-chain-table-row-A').click();
    await page.click(`#${prefix}-inspect-chain-btn`);
    const colors = () => page.evaluate(() => (window as any).__ribocodeTestApi.getInspectionColors('A') as Array<{
        tag: string; themeName: string; colors: Array<{ element: string; residue: string; color: number }>;
    }>);
    await expect.poll(async () => (await colors()).length).toBe(2);
    await expect.poll(async () => (await colors()).map(repr => repr.themeName)).toEqual([
        'ribocode-inspection', 'ribocode-inspection',
    ]);
    const nonCarbon = (await colors()).map(repr => repr.colors.filter(atom => atom.element !== 'C'));
    await page.click(`#${prefix}-representation-controls-toggle-btn`);
    await page.setInputFiles(`#${prefix}-chain-colours-file-input`, {
        name: 'inspect-chain.csv', mimeType: 'text/csv', buffer: Buffer.from('pdb_chain,color\nA,#123456\n'),
    });
    const chainTheme = page.locator(`#${prefix}-chain-colour-theme-select`);
    await chainTheme.selectOption({ label: 'inspect-chain' });
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        [0x123456, 0x123456], [0x123456, 0x123456],
    ]);
    await page.fill(`#${prefix}-chain-color-A`, '#345678');
    await page.click(`#${prefix}-chain-color-A-apply-btn`);
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        [0x345678, 0x345678], [0x345678, 0x345678],
    ]);
    await page.selectOption(`#${prefix}-color-mode-select`, 'residue-type');
    await page.setInputFiles(`#${prefix}-residue-colours-file-input`, {
        name: 'inspect-residue.csv', mimeType: 'text/csv', buffer: Buffer.from('residue_type,color\nGLY,#ABCDEF\nALA,#654321\n'),
    });
    await page.selectOption(`#${prefix}-residue-colour-theme-select`, { label: 'inspect-residue' });
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        [0xabcdef, 0x654321], [0xabcdef, 0x654321],
    ]);
    expect((await colors()).map(repr => repr.colors.filter(atom => atom.element !== 'C'))).toEqual(nonCarbon);
    await page.selectOption(`#${prefix}-residue-colour-theme-select`, 'default');
    const defaults = await page.evaluate(() => (window as any).__ribocodeTestApi.getDefaultResidueColorSamples('AlignedTo', 'A') as Array<{ residueType: string; color: string }>);
    const defaultColors = ['GLY', 'ALA'].map(residue =>
        Number.parseInt(defaults.find(entry => entry.residueType === residue)!.color.replace('#', ''), 16));
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        defaultColors, defaultColors,
    ]);
    await page.selectOption(`#${prefix}-color-mode-select`, 'chain');
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        [0x345678, 0x345678], [0x345678, 0x345678],
    ]);
    await page.click('#session-menu-btn');
    const download = page.waitForEvent('download');
    await page.locator('#session-menu-dropdown .session-menu-item:text-is("Save All")').click();
    const savedPath = await (await download).path();
    expect(savedPath).toBeTruthy();
    await page.reload();
    await page.locator('#session-menu-file-input-all').setInputFiles(savedPath!);
    await expect(page.getByRole('button', { name: /Hide inspection/i })).toBeVisible({ timeout: 60000 });
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        [0x345678, 0x345678], [0x345678, 0x345678],
    ]);
    expect((await colors()).map(repr => repr.colors.filter(atom => atom.element !== 'C'))).toEqual(nonCarbon);
    const rightPrefix = 'viewer-column-B-aligned';
    await page.setInputFiles(`#${rightPrefix}-file-input`, path.resolve('e2e/fixtures/inspection-colors.cif'));
    await expect(page.locator('#viewer-column-B').getByRole('button', { name: /Hide inspection/i })).toBeVisible({ timeout: 60000 });
    await page.click('#viewer-column-B-select-zoom-controls-toggle-btn');
    await page.click(`#${rightPrefix}-chain-controls-toggle-btn`);
    await page.click(`#${rightPrefix}-select-chain-controls-toggle-btn`);
    await page.getByTestId('viewer-column-B-chain-table-row-A').click();
    await page.click(`#${rightPrefix}-inspect-chain-btn`);
    await page.click(`#${rightPrefix}-representation-controls-toggle-btn`);
    await page.setInputFiles(`#${rightPrefix}-chain-colours-file-input`, {
        name: 'right-chain.csv', mimeType: 'text/csv', buffer: Buffer.from('pdb_chain,color\nA,#FEDCBA\n'),
    });
    await page.selectOption(`#${rightPrefix}-chain-colour-theme-select`, { label: 'right-chain' });
    await expect.poll(() => page.evaluate(() => {
        const representations = (window as any).__ribocodeTestApi.getInspectionColors('B') as Array<{
            themeName: string; colors: Array<{ element: string; color: number }>;
        }>;
        return representations.length > 0 && representations.every(repr =>
            repr.themeName === 'ribocode-inspection'
            && repr.colors.some(atom => atom.element === 'C')
            && repr.colors.filter(atom => atom.element === 'C').every(atom => atom.color === 0xfedcba));
    })).toBe(true);
    await expect.poll(async () => (await colors()).map(repr =>
        repr.colors.filter(atom => atom.element === 'C').map(atom => atom.color))).toEqual([
        [0x345678, 0x345678], [0x345678, 0x345678],
    ]);
});
