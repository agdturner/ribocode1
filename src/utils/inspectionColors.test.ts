/**
 * Inspection carbon colour delegation and native focus configuration tests.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT.
 * @version 1.0.0
 * @lastModified 2026-12-08
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CIF } from 'molstar/lib/mol-io/reader/cif';
import { trajectoryFromMmCIF } from 'molstar/lib/mol-model-formats/structure/mmcif';
import { Bond, Structure, StructureElement } from 'molstar/lib/mol-model/structure';
import { ColorTheme } from 'molstar/lib/mol-theme/color';
import { ElementSymbolColorTheme, ElementSymbolColorThemeProvider } from 'molstar/lib/mol-theme/color/element-symbol';
import { Color } from 'molstar/lib/mol-util/color';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { createChainColorTheme, createResidueTypeColorTheme } from './colors';
import { createInspectionColorThemeProvider, INSPECTION_COLOR_THEME, updateInspectionColors, withInspectionColorTask } from './inspectionColors';

let structure: Structure;
beforeAll(async () => {
    const parsed = await CIF.parseText(readFileSync(resolve('e2e/fixtures/inspection-colors.cif'), 'utf8')).run();
    if (parsed.isError) throw new Error(parsed.message);
    structure = Structure.ofModel((await trajectoryFromMmCIF(parsed.result.blocks[0]).run()).representative);
});

function setup() {
    const registry: ColorTheme.Registry = ColorTheme.createRegistry();
    const chain = createChainColorTheme('custom-chain', new Map([['A', Color(0x123456)]]));
    const residue = createResidueTypeColorTheme('custom-residue', new Map([
        ['GLY', Color(0xabcdef)], ['ALA', Color(0x654321)],
    ]));
    const chainFactory: ColorTheme.Factory<{}, 'group'> = (ctx, props) => ({
        ...chain.factory(ctx, props), factory: chainFactory, granularity: 'group',
        color: location => {
            if (!StructureElement.Location.is(location)) throw new Error('Expected atom location.');
            return chain.factory(ctx, props).color(location);
        },
    });
    const residueFactory: ColorTheme.Factory<ReturnType<typeof residue.getParams>, 'group'> = (ctx, props) => ({
        ...residue.factory(ctx, props), factory: residueFactory, granularity: 'group',
    });
    registry.add({ ...chain, factory: chainFactory });
    registry.add({ ...residue, factory: residueFactory });
    const snapshots: Array<{
        targetParams: { colorTheme: { name: string; params: object } };
        surroundingsParams: { colorTheme: { name: string; params: object } };
        nciParams: { colorTheme: { name: string; params: object } };
    }> = [];
    const updateBehavior = vi.fn(async (_behavior, update) => {
        const params = {
            targetParams: { colorTheme: { name: 'element-symbol', params: {} } },
            surroundingsParams: { colorTheme: { name: 'element-symbol', params: {} } },
            nciParams: { colorTheme: { name: 'interaction-type', params: {} } },
        };
        update(params);
        snapshots.push(params);
    });
    const getParent = vi.fn(() => ({ transform: { ref: 'aligned-to-ref' } }));
    const plugin = {
        helpers: { substructureParent: { get: getParent } },
        representation: { structure: { themes: { colorThemeRegistry: registry } } },
        state: { updateBehavior },
    };
    return { plugin, registry, snapshots, getParent, provider: createInspectionColorThemeProvider(plugin) };
}

describe('inspection colours', () => {
    it('uses the active dataset chain or residue theme only for carbon atoms', () => {
        const { provider } = setup();
        const ctx = { structure };
        const location = StructureElement.Location.create(structure, structure.units[0]);
        const elementTheme = ElementSymbolColorTheme(ctx, ElementSymbolColorThemeProvider.defaultValues);
        for (const [themeName, gly, ala] of [
            ['custom-chain', 0x123456, 0x123456],
            ['custom-residue', 0xabcdef, 0x654321],
        ] as const) {
            const theme = provider.factory(ctx, {
                sources: [{ structureRef: 'aligned-to-ref', themeName }, { structureRef: 'other-ref', themeName: 'custom-chain' }],
                revision: 1, sourceRef: '',
            });
            if (!('color' in theme)) throw new Error('Expected location colours.');
            location.element = structure.units[0].elements[0];
            expect(theme.color(location, false)).toBe(gly);
            location.element = structure.units[0].elements[3];
            expect(theme.color(location, false)).toBe(ala);
            for (const index of [1, 2, 4, 5]) {
                location.element = structure.units[0].elements[index];
                expect(theme.color(location, false)).toBe(elementTheme.color(location, false));
            }
        }
    });

    it('colours carbon bond halves through atom locations, including custom chain themes', () => {
        const { provider } = setup();
        const theme = provider.factory({ structure }, {
            sources: [{ structureRef: 'aligned-to-ref', themeName: 'custom-chain' }], revision: 1, sourceRef: '',
        });
        if (!('color' in theme)) throw new Error('Expected location colours.');
        const bond = Bond.Location(structure, structure.units[0], 0 as StructureElement.UnitIndex, structure, structure.units[0], 1 as StructureElement.UnitIndex);
        expect(theme.color(bond, false)).toBe(0x123456);
        const elementTheme = ElementSymbolColorTheme({ structure }, ElementSymbolColorThemeProvider.defaultValues);
        const reversed = Bond.Location(structure, structure.units[0], 1 as StructureElement.UnitIndex, structure, structure.units[0], 0 as StructureElement.UnitIndex);
        expect(theme.color(reversed, false)).toBe(elementTheme.color(reversed, false));
    });

    it('reports an unregistered delegated theme rather than silently using fallback colours', () => {
        const { provider } = setup();
        expect(() => provider.factory({ structure }, {
            sources: [{ structureRef: 'aligned-to-ref', themeName: 'missing' }], revision: 1, sourceRef: '',
        })).toThrow('not registered');
    });

    it('resolves different dataset themes through their parent structure references', () => {
        const { provider, getParent } = setup();
        const props = {
            sources: [
                { structureRef: 'aligned-to-ref', themeName: 'custom-chain' },
                { structureRef: 'aligned-ref', themeName: 'custom-residue' },
            ],
            revision: 1, sourceRef: '',
        };
        const location = StructureElement.Location.create(structure, structure.units[0], structure.units[0].elements[0]);
        const left = provider.factory({ structure }, props);
        getParent.mockReturnValue({ transform: { ref: 'aligned-ref' } });
        const right = provider.factory({ structure }, props);
        if (!('color' in left) || !('color' in right)) throw new Error('Expected location colours.');
        expect(left.color(location, false)).toBe(0x123456);
        expect(right.color(location, false)).toBe(0xabcdef);
        expect(getParent).toHaveBeenCalledWith(structure, true);
    });

    it('uses an explicit source before the selected structure is registered', () => {
        const { provider, getParent } = setup();
        const theme = provider.factory({ structure }, {
            sources: [{ structureRef: 'aligned-to-ref', themeName: 'custom-chain' }], revision: 1, sourceRef: 'aligned-to-ref',
        });
        if (!('color' in theme)) throw new Error('Expected location colours.');
        expect(theme.color(StructureElement.Location.create(structure, structure.units[0], structure.units[0].elements[0]), false)).toBe(0x123456);
        expect(getParent).not.toHaveBeenCalled();
    });

    it('updates target and surroundings, leaves interactions unchanged and forces same-name theme refreshes', async () => {
        const { plugin, registry, snapshots } = setup();
        const sources = [{ structureRef: 'aligned-to-ref', themeName: 'custom-chain' }];
        await updateInspectionColors(plugin, sources);
        await updateInspectionColors(plugin, sources);
        expect(registry.types.filter(([name]) => name === INSPECTION_COLOR_THEME)).toHaveLength(1);
        const [first, second] = snapshots;
        expect(first.targetParams.colorTheme).toEqual(first.surroundingsParams.colorTheme);
        expect(first.nciParams.colorTheme.name).toBe('interaction-type');
        expect(second.targetParams.colorTheme.params).toEqual({ sources, revision: 2 });
    });

    it('serializes colour updates and highlight operations without suppressing failures', async () => {
        const plugin = {} as PluginUIContext;
        const events: string[] = [];
        let release!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const first = withInspectionColorTask(plugin, async () => {
            events.push('start');
            await gate;
            events.push('end');
            throw new Error('colour update failed');
        });
        const second = withInspectionColorTask(plugin, async () => { events.push('next'); });
        await Promise.resolve();
        expect(events).toEqual(['start']);
        release();
        await expect(first).rejects.toThrow('colour update failed');
        await second;
        expect(events).toEqual(['start', 'end', 'next']);
    });
});
