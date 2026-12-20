import { Mat4 } from 'molstar/lib/mol-math/linear-algebra';
import { StructureElement } from 'molstar/lib/mol-model/structure';
import { InteractionsRepresentationProvider } from 'molstar/lib/mol-model-props/computed/representations/interactions';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { StructureFocusRepresentation } from 'molstar/lib/mol-plugin/behavior/dynamic/selection/structure-focus-representation';
import { StateTransforms } from 'molstar/lib/mol-plugin-state/transforms';
import { MolScriptBuilder as MS } from 'molstar/lib/mol-script/language/builder';
import type { Representation } from 'molstar/lib/mol-repr/representation';
import { getResiduesLoci } from './structure';
import { syncRenderBounds } from './comparisonTour';

interface InspectionViewer {
    viewer: PluginUIContext;
    moving: boolean;
    roots: string[];
    representations: Representation.Any[];
}

/**
 * Temporary detail is separate from the focus manager so existing inspection selections
 * and their history remain untouched. State updates finish before the first movie frame.
 */
export class MovieInspection {
    private entries: InspectionViewer[] = [];

    async add(viewer: PluginUIContext, structureRef: string, chainId: string, residueId: string, moving: boolean): Promise<void> {
        const loci = getResiduesLoci(viewer, structureRef, chainId, [residueId], { [residueId]: '' });
        if (!loci || StructureElement.Loci.isEmpty(loci)) throw new Error(`Cannot inspect ${chainId} ${residueId}.`);
        const parent = viewer.helpers.substructureParent.get(loci.structure);
        if (!parent?.obj) throw new Error('The inspection structure is unavailable.');
        const behavior = viewer.state.behaviors.cells.get(StructureFocusRepresentation.id);
        const params = behavior?.transform.params as ReturnType<typeof StructureFocusRepresentation.createDefaultParams> | undefined;
        if (!params) throw new Error('Mol* inspection settings are unavailable.');
        const remapped = StructureElement.Loci.remap(loci, parent.obj.data);
        const bundle = StructureElement.Bundle.fromLoci(StructureElement.Loci.extendToWholeResidues(remapped));
        const target = StructureElement.Bundle.toExpression(bundle);
        let surroundings = MS.struct.modifier.includeSurroundings({
            0: target, radius: params.expandRadius, 'as-whole-residues': true,
        });
        if (params.excludeTargetFromSurroundings) surroundings = MS.struct.modifier.exceptBy({ 0: surroundings, by: target });
        const update = viewer.state.data.build();
        const targetSel = update.to(parent).apply(StateTransforms.Model.StructureSelectionFromBundle,
            { bundle, label: '[Movie] Target' });
        const surroundingsSel = update.to(parent).apply(StateTransforms.Model.StructureSelectionFromExpression,
            { expression: surroundings, label: '[Movie] Surroundings' });
        const reprParams = (value: typeof params.targetParams) => ({
            ...value,
            type: { ...value.type, params: {
                ...value.type.params, ignoreHydrogens: params.ignoreHydrogens,
                ignoreHydrogensVariant: params.ignoreHydrogensVariant, ignoreLight: params.ignoreLight,
                material: params.material, clip: params.clip, interior: params.interior, animation: params.animation,
            } },
        });
        const reprs = [];
        if (params.components.includes('target')) {
            reprs.push(targetSel.apply(StateTransforms.Representation.StructureRepresentation3D, reprParams(params.targetParams), { tags: 'ribocode-movie-inspection-repr' }));
        }
        if (params.components.includes('surroundings')) {
            reprs.push(surroundingsSel.apply(StateTransforms.Representation.StructureRepresentation3D, reprParams(params.surroundingsParams), { tags: 'ribocode-movie-inspection-repr' }));
        }
        if (params.components.includes('interactions') && InteractionsRepresentationProvider.isApplicable(parent.obj.data)) {
            reprs.push(surroundingsSel.apply(StateTransforms.Representation.StructureRepresentation3D, reprParams(params.nciParams), { tags: 'ribocode-movie-inspection-repr' }));
        }
        if (!reprs.length) throw new Error('All Mol* inspection detail components are disabled.');
        const entry: InspectionViewer = { viewer, moving, roots: [targetSel.ref, surroundingsSel.ref], representations: [] };
        this.entries.push(entry);
        await update.commit({ revertOnError: true });
        for (const selector of reprs) {
            const repr = selector.selector.cell?.obj?.data.repr;
            if (!repr) throw new Error('Movie inspection detail could not be created.');
            repr.setState({ visible: false });
            viewer.canvas3d?.update(repr, true);
            entry.representations.push(repr);
        }
    }

    setVisible(visible: boolean, transform: Mat4): void {
        for (const entry of this.entries) {
            for (const repr of entry.representations) {
                repr.setState({ visible, transform: entry.moving ? transform : Mat4.identity() });
                syncRenderBounds(repr);
                entry.viewer.canvas3d?.update(repr, true);
            }
        }
    }

    async dispose(): Promise<void> {
        const errors: string[] = [];
        for (const { viewer, roots } of this.entries) {
            try {
                const update = viewer.state.data.build();
                for (const ref of roots) if (viewer.state.data.cells.has(ref)) update.delete(ref);
                await update.commit({ revertOnError: true });
                if (roots.some(ref => viewer.state.data.cells.has(ref))) throw new Error('Temporary inspection representations remain in the viewer.');
            } catch (error) {
                errors.push(error instanceof Error ? error.message : String(error));
            }
        }
        if (errors.length) throw new Error(errors.join('; '));
    }
}
