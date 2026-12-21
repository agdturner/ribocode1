import { StructureElement } from 'molstar/lib/mol-model/structure';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { createStructureRepresentationParams } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params';
import { StateTransforms } from 'molstar/lib/mol-plugin-state/transforms';
import { getResiduesLoci } from './structure';
import { getInspectionTargetColorTheme, SEQUENCE_COMPARISON_REPR_TAG, withInspectionColorTask } from './inspectionColors';

export class SequenceComparisonHighlight {
    private roots: Array<{ viewer: PluginUIContext; ref: string }> = [];

    async add(viewer: PluginUIContext, structureRef: string, chain: string, residues: string[]): Promise<void> {
        return withInspectionColorTask(viewer, async () => {
            const codes = Object.fromEntries(residues.map(id => [id, '']));
            const loci = getResiduesLoci(viewer, structureRef, chain, residues, codes);
            if (!loci || StructureElement.Loci.isEmpty(loci)) throw new Error(`Could not highlight residues in chain ${chain}.`);
            const structure = viewer.managers.structure.hierarchy.current.structures.find(
                item => item.cell.transform.ref === structureRef);
            const parent = structure?.transform?.cell ?? structure?.cell;
            if (!parent?.obj) throw new Error('The comparison structure is unavailable.');
            const bundle = StructureElement.Bundle.fromLoci(StructureElement.Loci.extendToWholeResidues(
                StructureElement.Loci.remap(loci, parent.obj.data)));
            const update = viewer.state.data.build();
            const selection = update.to(parent).apply(StateTransforms.Model.StructureSelectionFromBundle,
                { bundle, label: '[Sequence comparison] Matching stretch' });
            const colorTheme = getInspectionTargetColorTheme(viewer);
            if (!Array.isArray(colorTheme.params.sources)
                || !colorTheme.params.sources.some((source: { structureRef?: string }) => source.structureRef === structureRef)) {
                throw new Error('Inspection colours for the comparison dataset are not ready.');
            }
            const params = createStructureRepresentationParams(viewer, parent.obj.data, { type: 'ball-and-stick' });
            selection.apply(StateTransforms.Representation.StructureRepresentation3D,
                { ...params, colorTheme: { ...colorTheme, params: { ...colorTheme.params, sourceRef: structureRef } } },
                { tags: SEQUENCE_COMPARISON_REPR_TAG });
            this.roots.push({ viewer, ref: selection.ref });
            await update.commit({ revertOnError: true });
            if (!viewer.state.data.cells.has(selection.ref)) throw new Error('Sequence comparison highlight could not be created.');
        });
    }

    async dispose(): Promise<void> {
        const errors: string[] = [];
        for (const { viewer, ref } of this.roots) {
            try {
                await withInspectionColorTask(viewer, async () => {
                    if (viewer.state.data.cells.has(ref)) await viewer.state.data.build().delete(ref).commit({ revertOnError: true });
                    if (viewer.state.data.cells.has(ref)) throw new Error('Comparison highlight remains in the viewer.');
                });
            } catch (error) {
                errors.push(error instanceof Error ? error.message : String(error));
            }
        }
        if (errors.length) throw new Error(errors.join('; '));
        this.roots = [];
    }
}
