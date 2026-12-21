/**
 * Element colouring with dataset-theme carbon colours for Mol* inspection.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT.
 * @version 1.0.0
 * @lastModified 2026-12-08
 */
import { Bond, Structure, StructureElement, Unit } from 'molstar/lib/mol-model/structure';
import { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { StructureFocusRepresentation } from 'molstar/lib/mol-plugin/behavior/dynamic/selection/structure-focus-representation';
import { StateTransforms } from 'molstar/lib/mol-plugin-state/transforms';
import { ColorTheme } from 'molstar/lib/mol-theme/color';
import { ElementSymbolColorTheme, ElementSymbolColorThemeProvider } from 'molstar/lib/mol-theme/color/element-symbol';
import { ParamDefinition as PD } from 'molstar/lib/mol-util/param-definition';

export const INSPECTION_COLOR_THEME = 'ribocode-inspection';
export const SEQUENCE_COMPARISON_REPR_TAG = 'ribocode-sequence-comparison-repr';

export interface InspectionThemeSource {
    structureRef: string;
    themeName: string;
}

const Params = {
    sources: PD.Value<InspectionThemeSource[]>([], { isHidden: true }),
    revision: PD.Numeric(0, {}, { isHidden: true }),
    sourceRef: PD.Text('', { isHidden: true }),
};

interface InspectionColorPlugin {
    representation: { structure: { themes: { colorThemeRegistry: ColorTheme.Registry } } };
    helpers: { substructureParent: { get: (structure: Structure, ignoreDecorators?: boolean) => { transform: { ref: string } } | undefined } };
    state: Pick<PluginUIContext['state'], 'updateBehavior'>;
}

export function createInspectionColorThemeProvider(
    plugin: InspectionColorPlugin,
): ColorTheme.Provider<typeof Params> {
    const factory: ColorTheme.Factory<typeof Params, 'group'> = (ctx, props) => {
        const elements = ElementSymbolColorTheme(ctx, {
            ...ElementSymbolColorThemeProvider.defaultValues,
            carbonColor: { name: 'element-symbol', params: {} },
        });
        const ref = props.sourceRef || (ctx.structure && plugin.helpers.substructureParent.get(ctx.structure, true)?.transform.ref);
        const source = props.sources.find(entry => entry.structureRef === ref);
        const registry = plugin.representation.structure.themes.colorThemeRegistry;
        if (source && !registry.types.some(([name]) => name === source.themeName)) {
            throw new Error(`Inspection colour theme is not registered: ${source.themeName}`);
        }
        const carbon = source ? registry.create(source.themeName, ctx) : undefined;
        if (carbon && !('color' in carbon)) {
            throw new Error(`Inspection requires an atom-based colour theme: ${source?.themeName}`);
        }
        return {
            factory, granularity: 'group', props,
            contextHash: props.revision,
            color: (location, isSecondary) => {
                const atom = Bond.isLocation(location)
                    ? StructureElement.Location.create(
                        location.aStructure, location.aUnit, location.aUnit.elements[location.aIndex])
                    : location;
                if (carbon && 'color' in carbon && StructureElement.Location.is(atom) && Unit.isAtomic(atom.unit)
                    && atom.unit.model.atomicHierarchy.atoms.type_symbol.value(atom.element) === 'C') {
                    return carbon.color(atom, isSecondary);
                }
                return elements.color(location, isSecondary);
            },
            description: 'Active dataset theme for carbon; element colours for other atoms.',
        };
    };
    return {
        name: INSPECTION_COLOR_THEME,
        label: 'Ribocode Inspection',
        category: ColorTheme.Category.Atom,
        factory,
        getParams: () => Params,
        defaultValues: PD.getDefaultValues(Params),
        isApplicable: ctx => Boolean(ctx.structure),
    };
}

const revisions = new WeakMap<InspectionColorPlugin, number>();

export async function updateInspectionColors(plugin: InspectionColorPlugin, sources: InspectionThemeSource[]) {
    const registry = plugin.representation.structure.themes.colorThemeRegistry;
    if (!registry.types.some(([name]) => name === INSPECTION_COLOR_THEME)) registry.add(createInspectionColorThemeProvider(plugin));
    const revision = (revisions.get(plugin) ?? 0) + 1;
    revisions.set(plugin, revision);
    await plugin.state.updateBehavior(StructureFocusRepresentation, params => {
        const colorTheme = { name: INSPECTION_COLOR_THEME, params: { sources, revision } };
        params.targetParams.colorTheme = colorTheme;
        params.surroundingsParams.colorTheme = colorTheme;
    });
}

const colorTasks = new WeakMap<PluginUIContext, Promise<void>>();

export function withInspectionColorTask<T>(plugin: PluginUIContext, task: () => Promise<T>): Promise<T> {
    const result = (colorTasks.get(plugin) ?? Promise.resolve()).then(task);
    colorTasks.set(plugin, result.then(() => undefined, () => undefined));
    return result;
}

export function getInspectionTargetColorTheme(plugin: PluginUIContext) {
    const behavior = plugin.state.behaviors.cells.get(StructureFocusRepresentation.id);
    const params = behavior?.transform.params as ReturnType<typeof StructureFocusRepresentation.createDefaultParams> | undefined;
    if (!params || params.targetParams.colorTheme.name !== INSPECTION_COLOR_THEME) {
        throw new Error('Inspection colours are not ready.');
    }
    return params.targetParams.colorTheme;
}

export function updateViewerInspectionColors(plugin: PluginUIContext, sources: InspectionThemeSource[]): Promise<void> {
    return withInspectionColorTask(plugin, async () => {
        await updateInspectionColors(plugin, sources);
        const colorTheme = getInspectionTargetColorTheme(plugin);
        const representations = plugin.state.data.selectQ(q =>
            q.ofTransformer(StateTransforms.Representation.StructureRepresentation3D).withTag(SEQUENCE_COMPARISON_REPR_TAG));
        if (!representations.length) return;
        const update = plugin.state.data.build();
        for (const cell of representations) {
            update.to(cell).update(params => ({
                ...params,
                colorTheme: { ...colorTheme, params: { ...colorTheme.params, sourceRef: params.colorTheme.params.sourceRef } },
            }));
        }
        await update.commit({ revertOnError: true });
    });
}
