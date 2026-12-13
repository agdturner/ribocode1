
/**
 * Test suite for ViewerColumn component.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 * 
 * @author Copilot, Andy Turner
 * @version 1.0.1
 * @lastModified 2026-06-11
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
vi.mock('./MolstarContainer', () => ({
    default: ({ idPrefix }: { idPrefix?: string }) => (
        <div id={idPrefix ? `${idPrefix}-molstar-container` : undefined}>
            <div id={idPrefix ? `${idPrefix}-ribocode-viewer` : undefined} />
        </div>
    ),
}));
import ViewerColumn, { getMoleculeUIAlignedProps, idSuffix as viewerColumnIdSuffix } from './ViewerColumn';
import { idSuffix as moleculeIdSuffix } from './Molecule';
import { getLoadDataRowProps } from './ViewerColumn';

// Mock props for ViewerColumn
const loadDataRowProps = {
    representationType: 'spacefill',
    onRepresentationTypeChange: vi.fn(),
    representationTypeDisabled: false,
    onAddColorsClick: vi.fn(),
    addColorsDisabled: false,
    selectedSubunit: 'All',
    onSelectSubunit: vi.fn(),
    subunitSelectDisabled: false,
    onSubunitHighlight: vi.fn(),
    subunitHighlightOn: false,
    subunitHighlightDisabled: false,
    onSubunitInspect: vi.fn(),
    subunitInspectOn: false,
    subunitInspectDisabled: false,
    chainInfo: { chainLabels: new Map() },
    selectedChainId: '',
    onSelectChainId: vi.fn(),
    chainSelectDisabled: false,
    onChainHighlight: vi.fn(),
    chainHighlightOn: false,
    chainHighlightDisabled: true,
    onChainInspect: vi.fn(),
    chainInspectOn: false,
    chainInspectDisabled: true,
    residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
    selectedResidueIds: [],
    onSelectResidueIds: vi.fn(),
    residueSelectDisabled: false,
    onResidueHighlight: vi.fn(),
    residueHighlightOn: false,
    residueHighlightDisabled: true,
    onResidueInspect: vi.fn(),
    residueInspectOn: false,
    residueInspectDisabled: true,
    onAddRepresentationClick: vi.fn(),
    addRepresentationDisabled: false,
    fogEnabled: false,
    fogNear: 0.5,
    fogFar: 2.0,
    onFogEnabledChange: vi.fn(),
    onFogNearChange: vi.fn(),
    onFogFarChange: vi.fn(),
    clippingMinNear: 0.1,
    clippingRadius: 100,
    onClippingMinNearChange: vi.fn(),
    onClippingRadiusChange: vi.fn(),
};
// Minimal valid props for MoleculeUI
const minimalMoleculeUIProps = {
    label: 'Test Molecule',
    plugin: null,
    isVisible: true,
    onToggleVisibility: vi.fn(),
    chainZoomLabel: 'A',
    onChainZoom: vi.fn(),
    chainZoomDisabled: false,
    residueZoomLabel: '1',
    onResidueZoom: vi.fn(),
    residueZoomDisabled: false,
    isLoaded: true,
    forceUpdate: vi.fn(),
    representationRefs: [],
};
const moleculeUIAlignedToProps = { ...minimalMoleculeUIProps, label: 'MoleculeUI AlignedTo' };
const moleculeUIAlignedProps = { ...minimalMoleculeUIProps, label: 'MoleculeUI Aligned' };
const realignedMoleculeListProps = {
    molecules: [],
    molstar: { pluginRef: { current: null }, representationRefs: {}, repIdMap: {} },
    chainInfo: { chainLabels: new Map() },
    residueInfo: { residueLabels: new Map() },
    selectedResidueId: '',
    realignedStructRefs: {},
    setRealignedMolecules: vi.fn(),
    setRealignedRepRefs: vi.fn(),
    setRealignedStructRefs: vi.fn(),
    forceUpdate: vi.fn(),
    viewerKey: 'A',
    otherMolstar: { pluginRef: { current: null }, representationRefs: {}, repIdMap: {} },
    otherRealignedStructRefs: {},
    setOtherRealignedMolecules: vi.fn(),
    setOtherRealignedRepRefs: vi.fn(),
    setOtherRealignedStructRefs: vi.fn(),
};
const molstarContainerProps = {
    setViewer: vi.fn(),
};

describe('ViewerColumn', () => {


    it('renders all subcomponents with minimal valid props', () => {
        // The idPrefix logic in ViewerColumn composes viewerIdPrefix = `${idPrefix}-${viewerColumnIdSuffix}-${viewerKey}`
        const rootIdPrefix = `viewer-A-viewer-column-A`;
        const alignedToLabel = 'MoleculeUI AlignedTo';
        const alignedLabel = 'MoleculeUI Aligned';
        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowProps}
                loadDataRowPropsAligned={loadDataRowProps}
                moleculeUIAlignedToProps={{ ...moleculeUIAlignedToProps, label: alignedToLabel }}
                moleculeUIAlignedProps={{ ...moleculeUIAlignedProps, label: alignedLabel }}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={"viewer-A"}
            />
        );
        // The id construction matches MoleculeUI: `${idPrefix}-${moleculeIdSuffix}-${label.replace(/\s+/g, '-').toLowerCase()}`
        const alignedToId = `${rootIdPrefix}-${moleculeIdSuffix}-${alignedToLabel.replace(/\s+/g, '-').toLowerCase()}`;
        const alignedId = `${rootIdPrefix}-${moleculeIdSuffix}-${alignedLabel.replace(/\s+/g, '-').toLowerCase()}`;
        const alignedTo = document.getElementById(alignedToId);
        const aligned = document.getElementById(alignedId);
        expect(alignedTo).toBeInTheDocument();
        expect(aligned).toBeInTheDocument();
    });

    it('applies idPrefix to the ViewerColumn and nested viewer roots', () => {
        const idPrefix = 'test-root';
        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowProps}
                loadDataRowPropsAligned={loadDataRowProps}
                moleculeUIAlignedToProps={moleculeUIAlignedToProps}
                moleculeUIAlignedProps={moleculeUIAlignedProps}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={idPrefix}
            />
        );
        // Root div id
        const root = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A`);
        expect(root).toBeInTheDocument();
        const ribocodeViewer = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-ribocode-viewer`);
        expect(ribocodeViewer).toBeInTheDocument();
    });

    it('renders advanced Mol* controls toggle collapsed by default and toggles open/closed', () => {
        const idPrefix = 'test-root';
        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowProps}
                loadDataRowPropsAligned={loadDataRowProps}
                moleculeUIAlignedToProps={moleculeUIAlignedToProps}
                moleculeUIAlignedProps={moleculeUIAlignedProps}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={idPrefix}
            />
        );

        const toggleButton = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-toggle-btn`);
        expect(toggleButton).toBeInTheDocument();
        expect(toggleButton).toHaveTextContent('Show Advanced Mol* Controls');
        expect(toggleButton).toHaveAttribute('title', 'Show Advanced Mol* Controls.');

        const closedPanel = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-panel`);
        expect(closedPanel).toBeNull();

        fireEvent.click(toggleButton as HTMLElement);
        expect(toggleButton).toHaveTextContent('Hide Advanced Mol* Controls');
        expect(toggleButton).toHaveAttribute('title', 'Hide Advanced Mol* Controls.');
        const openedPanel = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-panel`);
        expect(openedPanel).toBeInTheDocument();

        fireEvent.click(toggleButton as HTMLElement);
        expect(toggleButton).toHaveTextContent('Show Advanced Mol* Controls');
        expect(toggleButton).toHaveAttribute('title', 'Show Advanced Mol* Controls.');
        const reClosedPanel = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-panel`);
        expect(reClosedPanel).toBeNull();
    });

    it('toggles Select and Zoom controls and chain finder visibility', () => {
        const idPrefix = 'test-root';
        const loadDataRowPropsWithChains = {
            ...loadDataRowProps,
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
        };
        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowPropsWithChains}
                loadDataRowPropsAligned={loadDataRowPropsWithChains}
                moleculeUIAlignedToProps={moleculeUIAlignedToProps}
                moleculeUIAlignedProps={moleculeUIAlignedProps}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={idPrefix}
            />
        );

        const toggleButton = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-select-zoom-controls-toggle-btn`);
        expect(toggleButton).toBeInTheDocument();
        expect(toggleButton).toHaveTextContent('Show Select and Zoom Controls');
        expect(toggleButton).toHaveAttribute('title', 'Show Select and Zoom Controls.');
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeNull();

        fireEvent.click(toggleButton as HTMLElement);
        expect(toggleButton).toHaveTextContent('Hide Select and Zoom Controls');
        expect(toggleButton).toHaveAttribute('title', 'Hide Select and Zoom Controls.');
        const visibilityToggle = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-visibility-controls-toggle-btn`);
        expect(visibilityToggle).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-zoom-extra-radius`)).toBeNull();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-zoom-min-radius`)).toBeNull();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-selection-display-mode`)).toBeNull();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-dim-unselected-toggle-btn`)).toBeNull();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-dim-unselected-strength`)).toBeNull();
        fireEvent.click(visibilityToggle as HTMLElement);
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-zoom-extra-radius`)).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-zoom-min-radius`)).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-selection-display-mode`)).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-dim-unselected-toggle-btn`)).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-dim-unselected-strength`)).toBeInTheDocument();
        const chainControlsToggle = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-chain-controls-toggle-btn`);
        expect(chainControlsToggle).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeNull();

        fireEvent.click(chainControlsToggle as HTMLElement);
        const selectChainControlsToggle = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-select-chain-controls-toggle-btn`);
        expect(selectChainControlsToggle).toBeInTheDocument();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeNull();

        fireEvent.click(selectChainControlsToggle as HTMLElement);
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeInTheDocument();

        fireEvent.click(selectChainControlsToggle as HTMLElement);
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeNull();

        fireEvent.click(chainControlsToggle as HTMLElement);
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeNull();

        fireEvent.click(toggleButton as HTMLElement);
        expect(toggleButton).toHaveTextContent('Show Select and Zoom Controls');
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-chain-table-container`)).toBeNull();
    });

    it('forwards inspect handlers to SelectZoomControls in active panel', () => {
        const idPrefix = 'test-root';
        const onSubunitInspect = vi.fn();
        const onChainInspect = vi.fn();
        const onResidueInspect = vi.fn();
        const loadDataRowPropsWithInspect = {
            ...loadDataRowProps,
            selectedSubunit: 'Large',
            subunitToChainIds: new Map([['Large', new Set(['A'])]]),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            selectedResidueIds: ['1'],
            residueInfo: { residueLabels: new Map([['1', { id: '1', name: 'Residue 1', compId: 'ALA', seqNumber: 1, insCode: '' }]]), residueToAtomIds: { '1': ['a1'] } },
            onSubunitInspect,
            onChainInspect,
            onResidueInspect,
            subunitInspectDisabled: false,
            chainInspectDisabled: false,
            residueInspectDisabled: false,
        };

        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowPropsWithInspect}
                loadDataRowPropsAligned={loadDataRowPropsWithInspect}
                moleculeUIAlignedToProps={moleculeUIAlignedToProps}
                moleculeUIAlignedProps={moleculeUIAlignedProps}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={idPrefix}
            />
        );

        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-select-zoom-controls-toggle-btn`) as HTMLElement);
        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-subunit-controls-toggle-btn`) as HTMLElement);
        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-chain-controls-toggle-btn`) as HTMLElement);
        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-select-chain-controls-toggle-btn`) as HTMLElement);
        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-residue-controls-toggle-btn`) as HTMLElement);

        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-inspect-subunit-btn`) as HTMLElement);
        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-inspect-chain-btn`) as HTMLElement);
        fireEvent.click(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-inspect-residue-btn`) as HTMLElement);

        expect(onSubunitInspect).toHaveBeenCalled();
        expect(onChainInspect).toHaveBeenCalled();
        expect(onResidueInspect).toHaveBeenCalled();
    });

    it('renders Mol* viewer above controls so both columns stay top-aligned', () => {
        const idPrefix = 'test-root';
        const loadDataRowPropsWithChains = {
            ...loadDataRowProps,
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
        };
        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowPropsWithChains}
                loadDataRowPropsAligned={loadDataRowPropsWithChains}
                moleculeUIAlignedToProps={moleculeUIAlignedToProps}
                moleculeUIAlignedProps={moleculeUIAlignedProps}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={idPrefix}
            />
        );

        const root = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A`);
        const molstarContainer = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-molstar-container`);
        const clippingToggle = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-clipping-controls-toggle-btn`);
        const selectZoomToggle = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-select-zoom-controls-toggle-btn`);
        const toggleButton = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-toggle-btn`);

        expect(root).toBeInTheDocument();
        expect(molstarContainer).toBeInTheDocument();
        expect(clippingToggle).toBeInTheDocument();
        expect(selectZoomToggle).toBeInTheDocument();
        expect(toggleButton).toBeInTheDocument();

        expect(root?.firstElementChild?.id).toBe(`${idPrefix}-${viewerColumnIdSuffix}-A-molstar-container`);

        const rootChildren = Array.from(root?.children ?? []);
        expect(rootChildren[1]?.classList.contains('molecule-row')).toBe(true);
        expect(rootChildren[2]?.classList.contains('molecule-row')).toBe(true);

        const clippingControls = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clipping-controls`);
        expect(clippingControls).toBeNull();

        const children = Array.from(root?.children ?? []);
        const selectZoomToggleIndex = children.findIndex((child) => child.id === `${idPrefix}-${viewerColumnIdSuffix}-A-select-zoom-controls-toggle-btn`);
        const toggleIndex = children.findIndex((child) => child.id === `${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-toggle-btn`);

        expect(selectZoomToggleIndex).toBeGreaterThan(-1);
        expect(toggleIndex).toBeGreaterThan(selectZoomToggleIndex);

        fireEvent.click(toggleButton as HTMLElement);
        const advancedPanel = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-panel`);
        expect(advancedPanel).toBeInTheDocument();

        const updatedChildren = Array.from(root?.children ?? []);
        const panelIndex = updatedChildren.findIndex((child) => child.id === `${idPrefix}-${viewerColumnIdSuffix}-A-advanced-molstar-controls-panel`);
        expect(panelIndex).toBeGreaterThan(toggleIndex);
    });

    it('toggles clipping controls and wires minNear/clipRadius callbacks', () => {
        const idPrefix = 'test-root';
        const onClippingMinNearChange = vi.fn();
        const onClippingRadiusChange = vi.fn();
        const onResetClipping = vi.fn();
        const loadDataRowPropsWithCamera = {
            ...loadDataRowProps,
            clippingMinNear: 1,
            clippingRadius: 100,
            onClippingMinNearChange,
            onClippingRadiusChange,
            onResetClipping,
        };

        render(
            <ViewerColumn
                viewerKey="A"
                loadDataRowPropsAlignedTo={loadDataRowPropsWithCamera}
                loadDataRowPropsAligned={loadDataRowPropsWithCamera}
                moleculeUIAlignedToProps={moleculeUIAlignedToProps}
                moleculeUIAlignedProps={moleculeUIAlignedProps}
                realignedMoleculeListProps={realignedMoleculeListProps}
                molstarContainerProps={molstarContainerProps}
                idPrefix={idPrefix}
            />
        );

        const root = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A`);
        const children = Array.from(root?.children ?? []);
        const clippingToggleIndex = children.findIndex((child) => child.id === `${idPrefix}-${viewerColumnIdSuffix}-A-clipping-controls-toggle-btn`);
        const clippingIndex = children.findIndex((child) => child.id === `${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clipping-controls`);
        const selectZoomToggleIndex = children.findIndex((child) => child.id === `${idPrefix}-${viewerColumnIdSuffix}-A-select-zoom-controls-toggle-btn`);
        expect(clippingToggleIndex).toBeGreaterThan(-1);
        expect(clippingIndex).toBe(-1);
        expect(selectZoomToggleIndex).toBeGreaterThan(clippingToggleIndex);

        const clippingToggle = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-clipping-controls-toggle-btn`) as HTMLButtonElement;
        expect(clippingToggle).toHaveTextContent('Show Clipping Controls');
        expect(clippingToggle).toHaveAttribute('title', 'Show Clipping Controls.');
        fireEvent.click(clippingToggle);
        expect(clippingToggle).toHaveTextContent('Hide Clipping Controls');
        expect(clippingToggle).toHaveAttribute('title', 'Hide Clipping Controls.');

        const nearNumber = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clip-near-number`) as HTMLInputElement;
        const farNumber = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clip-far-number`) as HTMLInputElement;
        const nearResetBtn = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clip-near-reset-btn`) as HTMLButtonElement;
        const farResetBtn = document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clip-far-reset-btn`) as HTMLButtonElement;

        // Number boxes with arrows replace the sliders.
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clip-near-range`)).toBeNull();
        expect(document.getElementById(`${idPrefix}-${viewerColumnIdSuffix}-A-alignedto-clip-far-range`)).toBeNull();
        expect(nearNumber).toHaveAttribute('type', 'number');
        expect(nearNumber).toHaveAttribute('step', '1');
        expect(farNumber).toHaveAttribute('step', '1');
        expect(screen.getByLabelText('Min Near:')).toBe(nearNumber);
        expect(screen.getByLabelText('Clip Radius:')).toBe(farNumber);
        expect(nearResetBtn).toBeInTheDocument();
        expect(farResetBtn).toBeInTheDocument();
        expect(nearNumber).toHaveAttribute(
            'title',
            'Minimum near clipping distance, controlling how much of the nearest geometry is clipped. Type a value or use the arrows to step by 1.'
        );
        expect(farNumber).toHaveAttribute(
            'title',
            'Clipping radius, controlling how much of the structure remains visible. Type a value or use the arrows to step by 1.'
        );
        expect(nearResetBtn).toHaveAttribute('title', 'Reset Min Near to its default value.');
        expect(farResetBtn).toHaveAttribute('title', 'Reset Clip Radius to its default value.');

        fireEvent.change(nearNumber, { target: { value: '0.5' } });
        expect(onClippingMinNearChange).toHaveBeenCalledWith(0.5);

        fireEvent.change(farNumber, { target: { value: '80' } });
        expect(onClippingRadiusChange).toHaveBeenCalledWith(80);

        fireEvent.click(nearResetBtn);
        expect(onClippingMinNearChange).toHaveBeenLastCalledWith(1);

        fireEvent.click(farResetBtn);
        expect(onClippingRadiusChange).toHaveBeenLastCalledWith(100);

        expect(onResetClipping).not.toHaveBeenCalled();
    });

    it('keeps representation visibility toggles local to one viewer even when sync is enabled', async () => {
        const getCellA = vi.fn().mockReturnValue(undefined);
        const getCellB = vi.fn().mockReturnValue(undefined);
        const pluginA = {
            state: { data: { cells: { get: getCellA } } },
            canvas3d: { requestDraw: vi.fn() },
        } as any;
        const pluginB = {
            state: { data: { cells: { get: getCellB } } },
            canvas3d: { requestDraw: vi.fn() },
        } as any;

        const molstarA = {
            pluginRef: { current: pluginA },
            repIdMap: { Aligned: { shared: 'rep-a' } },
        } as any;
        const molstarB = {
            pluginRef: { current: pluginB },
            repIdMap: { Aligned: { shared: 'rep-b' } },
        } as any;

        const props = getMoleculeUIAlignedProps({
            molstar: molstarA,
            otherMolstar: molstarB,
            viewer: { viewerKey: 'A', moleculeAligned: { label: 'Aligned' }, ref: { current: pluginA } },
            isVisible: true,
            onToggleVisibility: vi.fn(),
            chainZoomLabel: '',
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            subunitZoomLabel: '',
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            residueZoomLabel: '',
            onResidueZoom: vi.fn(),
            residueZoomDisabled: false,
            isLoaded: true,
            forceUpdate: vi.fn(),
            representationRefs: ['rep-a'],
            syncEnabled: true,
            deleteRepresentation: vi.fn(),
            repIdMap: { Aligned: { shared: 'rep-a' } },
            Aligned: 'Aligned',
            chainInfoAligned: {},
            selectedChainIdAligned: '',
            residueInfoAligned: {},
            selectedResidueIdAligned: '',
        });

        props.onToggleRepVisibility('rep-a');

        expect(getCellA).toHaveBeenCalledWith('rep-a');
        expect(getCellB).not.toHaveBeenCalled();
    });

    it('passes per-viewer visibility flags when adding representations', () => {
        const addRepresentationA = vi.fn();
        const addRepresentationB = vi.fn();
        const viewer = {
            key: 'A',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: false,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;
        const otherViewer = {
            key: 'B',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;

        const props = getLoadDataRowProps({
            viewer,
            otherViewer,
            molstar: {
                addRepresentation: addRepresentationA,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            otherMolstar: {
                addRepresentation: addRepresentationB,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            realignedStructRefs: {},
            otherRealignedStructRefs: {},
            isMoleculeAlignedLoaded: true,
            isMoleculeAlignedToLoaded: true,
            viewerReady: true,
            otherViewerReady: true,
            representationType: 'spacefill',
            setRepresentationType: vi.fn(),
            colorsFile: { handleButtonClick: vi.fn(), inputRef: { current: null }, handleFileChange: vi.fn() },
            isMoleculeColoursLoaded: false,
            structureRef: 'ref-a',
            otherStructureRef: 'ref-b',
            selectedSubunit: 'All',
            setSelectedSubunit: vi.fn(),
            subunitZoomLabel: 'All',
            onSubunitHighlight: vi.fn(),
            subunitHighlightOn: false,
            subunitHighlightDisabled: false,
            onSubunitInspect: vi.fn(),
            subunitInspectOn: false,
            subunitInspectDisabled: false,
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            subunitToChainIds: new Map(),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            setSelectedChainId: vi.fn(),
            chainZoomLabel: 'Chain A',
            onChainHighlight: vi.fn(),
            chainHighlightOn: false,
            chainHighlightDisabled: false,
            onChainInspect: vi.fn(),
            chainInspectOn: false,
            chainInspectDisabled: false,
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
            selectedResidueIds: [],
            setSelectedResidueIds: vi.fn(),
            residueZoomLabel: '',
            onResidueHighlight: vi.fn(),
            residueHighlightOn: false,
            residueHighlightDisabled: true,
            onResidueInspect: vi.fn(),
            residueInspectOn: false,
            residueInspectDisabled: true,
            onResidueZoom: vi.fn(),
            residueZoomDisabled: true,
            zoomExtraRadius: 0,
            setZoomExtraRadius: vi.fn(),
            zoomMinRadius: 0,
            setZoomMinRadius: vi.fn(),
            fog: { enabled: false, near: 0, far: 100 },
            setFog: { setEnabled: vi.fn(), setNear: vi.fn(), setFar: vi.fn() },
            clipping: { minNear: 1, clipRadius: 100 },
            setClipping: { setMinNear: vi.fn(), setClipRadius: vi.fn() },
            updateFog: vi.fn(),
            handleFileChange: vi.fn(),
            Aligned: 'Aligned',
            allowedRepresentationTypes: ['spacefill'] as any,
            syncEnabled: false,
            realignedRepRefs: {},
            setRealignedRepRefs: vi.fn(),
            setRealignedStructRefs: vi.fn(),
        });

        props.onAddRepresentationClick();

        expect(addRepresentationA).toHaveBeenCalledWith(
            'Aligned',
            'ref-a',
            'spacefill',
            expect.any(Object),
            expect.any(String),
            false,
            expect.objectContaining({
                activeThemeKind: 'chain',
                chainThemeName: 'default',
                residueThemeName: 'default',
            })
        );
        expect(addRepresentationB).toHaveBeenCalledWith(
            'Aligned',
            'ref-b',
            'spacefill',
            expect.any(Object),
            expect.any(String),
            true,
            expect.objectContaining({
                activeThemeKind: 'chain',
                chainThemeName: 'default',
                residueThemeName: 'default',
            })
        );
    });

    it('creates new representations with the theme resolved by the app', async () => {
        const addRepresentationA = vi.fn().mockResolvedValue('rep-a');
        const addRepresentationB = vi.fn().mockResolvedValue('rep-b');
        const resolveAddedRepresentationTheme = vi.fn(() => ({
            activeThemeKind: 'residue-type' as const,
            colorThemeName: 'Aligned-default-residue-colors',
            chainThemeName: 'default',
            residueThemeName: 'Aligned-default-residue-colors',
        }));
        const viewer = {
            key: 'A',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;
        const otherViewer = { ...viewer, key: 'B' } as any;

        const props = getLoadDataRowProps({
            viewer,
            otherViewer,
            molstar: {
                addRepresentation: addRepresentationA,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            otherMolstar: {
                addRepresentation: addRepresentationB,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            realignedStructRefs: {},
            otherRealignedStructRefs: {},
            isMoleculeAlignedLoaded: true,
            isMoleculeAlignedToLoaded: true,
            viewerReady: true,
            otherViewerReady: true,
            representationType: 'spacefill',
            setRepresentationType: vi.fn(),
            colorsFile: { handleButtonClick: vi.fn(), inputRef: { current: null }, handleFileChange: vi.fn() },
            isMoleculeColoursLoaded: false,
            structureRef: 'ref-a',
            otherStructureRef: 'ref-b',
            selectedSubunit: 'All',
            setSelectedSubunit: vi.fn(),
            subunitZoomLabel: 'All',
            onSubunitHighlight: vi.fn(),
            subunitHighlightOn: false,
            subunitHighlightDisabled: false,
            onSubunitInspect: vi.fn(),
            subunitInspectOn: false,
            subunitInspectDisabled: false,
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            subunitToChainIds: new Map(),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            setSelectedChainId: vi.fn(),
            chainZoomLabel: 'Chain A',
            onChainHighlight: vi.fn(),
            chainHighlightOn: false,
            chainHighlightDisabled: false,
            onChainInspect: vi.fn(),
            chainInspectOn: false,
            chainInspectDisabled: false,
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
            selectedResidueIds: [],
            setSelectedResidueIds: vi.fn(),
            residueZoomLabel: '',
            onResidueHighlight: vi.fn(),
            residueHighlightOn: false,
            residueHighlightDisabled: true,
            onResidueInspect: vi.fn(),
            residueInspectOn: false,
            residueInspectDisabled: true,
            onResidueZoom: vi.fn(),
            residueZoomDisabled: true,
            zoomExtraRadius: 0,
            setZoomExtraRadius: vi.fn(),
            zoomMinRadius: 0,
            setZoomMinRadius: vi.fn(),
            fog: { enabled: false, near: 0, far: 100 },
            setFog: { setEnabled: vi.fn(), setNear: vi.fn(), setFar: vi.fn() },
            clipping: { minNear: 1, clipRadius: 100 },
            setClipping: { setMinNear: vi.fn(), setClipRadius: vi.fn() },
            updateFog: vi.fn(),
            handleFileChange: vi.fn(),
            Aligned: 'Aligned',
            allowedRepresentationTypes: ['spacefill'] as any,
            syncEnabled: false,
            realignedRepRefs: {},
            setRealignedRepRefs: vi.fn(),
            setRealignedStructRefs: vi.fn(),
            colorMode: 'chain',
            resolveAddedRepresentationTheme,
        });

        await props.onAddRepresentationClick();

        const expectedTheme = {
            name: 'Aligned-default-residue-colors',
            params: { __ribocodeActiveThemeKind: 'residue-type' },
        };
        const expectedPrefs = {
            activeThemeKind: 'residue-type',
            chainThemeName: 'default',
            residueThemeName: 'Aligned-default-residue-colors',
        };
        expect(addRepresentationA).toHaveBeenCalledWith('Aligned', 'ref-a', 'spacefill', expectedTheme, expect.any(String), true, expectedPrefs);
        expect(addRepresentationB).toHaveBeenCalledWith('Aligned', 'ref-b', 'spacefill', expectedTheme, expect.any(String), true, expectedPrefs);
    });

    it('uses selected colour theme for new representations', () => {
        const addRepresentationA = vi.fn();
        const addRepresentationB = vi.fn();
        const viewer = {
            key: 'A',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;
        const otherViewer = {
            key: 'B',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;

        const props = getLoadDataRowProps({
            viewer,
            otherViewer,
            molstar: {
                addRepresentation: addRepresentationA,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            otherMolstar: {
                addRepresentation: addRepresentationB,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            realignedStructRefs: {},
            otherRealignedStructRefs: {},
            isMoleculeAlignedLoaded: true,
            isMoleculeAlignedToLoaded: true,
            viewerReady: true,
            otherViewerReady: true,
            representationType: 'spacefill',
            setRepresentationType: vi.fn(),
            colorsFile: { handleButtonClick: vi.fn(), inputRef: { current: null }, handleFileChange: vi.fn() },
            isMoleculeColoursLoaded: true,
            colorThemeOptions: [
                { value: 'default', label: 'Default' },
                { value: 'Aligned-custom-chain-colors-1', label: 'Custom 1' },
            ],
            selectedColorThemeName: 'Aligned-custom-chain-colors-1',
            setSelectedColorThemeName: vi.fn(),
            onRemoveColorTheme: vi.fn(),
            removeColorThemeDisabled: false,
            structureRef: 'ref-a',
            otherStructureRef: 'ref-b',
            selectedSubunit: 'All',
            setSelectedSubunit: vi.fn(),
            subunitZoomLabel: 'All',
            onSubunitHighlight: vi.fn(),
            subunitHighlightOn: false,
            subunitHighlightDisabled: false,
            onSubunitInspect: vi.fn(),
            subunitInspectOn: false,
            subunitInspectDisabled: false,
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            subunitToChainIds: new Map(),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            setSelectedChainId: vi.fn(),
            chainZoomLabel: 'Chain A',
            onChainHighlight: vi.fn(),
            chainHighlightOn: false,
            chainHighlightDisabled: false,
            onChainInspect: vi.fn(),
            chainInspectOn: false,
            chainInspectDisabled: false,
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
            selectedResidueIds: [],
            setSelectedResidueIds: vi.fn(),
            residueZoomLabel: '',
            onResidueHighlight: vi.fn(),
            residueHighlightOn: false,
            residueHighlightDisabled: true,
            onResidueInspect: vi.fn(),
            residueInspectOn: false,
            residueInspectDisabled: true,
            onResidueZoom: vi.fn(),
            residueZoomDisabled: true,
            zoomExtraRadius: 0,
            setZoomExtraRadius: vi.fn(),
            zoomMinRadius: 0,
            setZoomMinRadius: vi.fn(),
            fog: { enabled: false, near: 0, far: 100 },
            setFog: { setEnabled: vi.fn(), setNear: vi.fn(), setFar: vi.fn() },
            clipping: { minNear: 1, clipRadius: 100 },
            setClipping: { setMinNear: vi.fn(), setClipRadius: vi.fn() },
            updateFog: vi.fn(),
            handleFileChange: vi.fn(),
            Aligned: 'Aligned',
            allowedRepresentationTypes: ['spacefill'] as any,
            syncEnabled: false,
            realignedRepRefs: {},
            setRealignedRepRefs: vi.fn(),
            setRealignedStructRefs: vi.fn(),
        });

        props.onAddRepresentationClick();

        expect(addRepresentationA).toHaveBeenCalledWith(
            'Aligned',
            'ref-a',
            'spacefill',
            {
                name: 'Aligned-custom-chain-colors-1',
                params: { __ribocodeActiveThemeKind: 'chain' },
            },
            expect.any(String),
            true,
            expect.objectContaining({
                activeThemeKind: 'chain',
                chainThemeName: 'Aligned-custom-chain-colors-1',
                residueThemeName: 'default',
            })
        );
    });

    it('adds representation with residue theme metadata when Theme Type is residue', () => {
        const addRepresentationA = vi.fn();
        const addRepresentationB = vi.fn();
        const viewer = {
            key: 'A',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;
        const otherViewer = {
            key: 'B',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: null },
        } as any;

        const props = getLoadDataRowProps({
            viewer,
            otherViewer,
            molstar: {
                addRepresentation: addRepresentationA,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            otherMolstar: {
                addRepresentation: addRepresentationB,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: null },
            },
            realignedStructRefs: {},
            otherRealignedStructRefs: {},
            isMoleculeAlignedLoaded: true,
            isMoleculeAlignedToLoaded: true,
            viewerReady: true,
            otherViewerReady: true,
            representationType: 'spacefill',
            setRepresentationType: vi.fn(),
            colorsFile: { handleButtonClick: vi.fn(), inputRef: { current: null }, handleFileChange: vi.fn() },
            isMoleculeColoursLoaded: true,
            colorMode: 'residue-type',
            residueThemeOptions: [
                { value: 'default', label: 'Default' },
                { value: 'Aligned-custom-residue-colors-1', label: 'Custom Residue 1' },
            ],
            selectedResidueThemeName: 'Aligned-custom-residue-colors-1',
            setSelectedResidueThemeName: vi.fn(),
            structureRef: 'ref-a',
            otherStructureRef: 'ref-b',
            selectedSubunit: 'All',
            setSelectedSubunit: vi.fn(),
            subunitZoomLabel: 'All',
            onSubunitHighlight: vi.fn(),
            subunitHighlightOn: false,
            subunitHighlightDisabled: false,
            onSubunitInspect: vi.fn(),
            subunitInspectOn: false,
            subunitInspectDisabled: false,
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            subunitToChainIds: new Map(),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            setSelectedChainId: vi.fn(),
            chainZoomLabel: 'Chain A',
            onChainHighlight: vi.fn(),
            chainHighlightOn: false,
            chainHighlightDisabled: false,
            onChainInspect: vi.fn(),
            chainInspectOn: false,
            chainInspectDisabled: false,
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
            selectedResidueIds: [],
            setSelectedResidueIds: vi.fn(),
            residueZoomLabel: '',
            onResidueHighlight: vi.fn(),
            residueHighlightOn: false,
            residueHighlightDisabled: true,
            onResidueInspect: vi.fn(),
            residueInspectOn: false,
            residueInspectDisabled: true,
            onResidueZoom: vi.fn(),
            residueZoomDisabled: true,
            zoomExtraRadius: 0,
            setZoomExtraRadius: vi.fn(),
            zoomMinRadius: 0,
            setZoomMinRadius: vi.fn(),
            fog: { enabled: false, near: 0, far: 100 },
            setFog: { setEnabled: vi.fn(), setNear: vi.fn(), setFar: vi.fn() },
            clipping: { minNear: 1, clipRadius: 100 },
            setClipping: { setMinNear: vi.fn(), setClipRadius: vi.fn() },
            updateFog: vi.fn(),
            handleFileChange: vi.fn(),
            Aligned: 'Aligned',
            allowedRepresentationTypes: ['spacefill'] as any,
            syncEnabled: false,
            realignedRepRefs: {},
            setRealignedRepRefs: vi.fn(),
            setRealignedStructRefs: vi.fn(),
        });

        props.onAddRepresentationClick();

        expect(addRepresentationA).toHaveBeenCalledWith(
            'Aligned',
            'ref-a',
            'spacefill',
            {
                name: 'Aligned-custom-residue-colors-1',
                params: { __ribocodeActiveThemeKind: 'residue-type' },
            },
            expect.any(String),
            true,
            expect.objectContaining({
                activeThemeKind: 'residue-type',
                residueThemeName: 'Aligned-custom-residue-colors-1',
            })
        );
    });

    it('restores both viewer cameras after adding a representation when sync is enabled', async () => {
        const addRepresentationA = vi.fn().mockResolvedValue('rep-a');
        const addRepresentationB = vi.fn().mockResolvedValue('rep-b');

        const snapshotA = {
            position: [10, 11, 12],
            target: [1, 2, 3],
            up: [0, 1, 0],
            radius: 7,
        };
        const snapshotB = {
            position: [20, 21, 22],
            target: [4, 5, 6],
            up: [0, 1, 0],
            radius: 9,
        };

        const setStateA = vi.fn();
        const setStateB = vi.fn();
        const requestDrawA = vi.fn();
        const requestDrawB = vi.fn();

        const pluginA = {
            canvas3d: {
                camera: {
                    getSnapshot: vi.fn(() => snapshotA),
                    setState: setStateA,
                    state: { marker: 'a' },
                },
                requestDraw: requestDrawA,
            },
        };

        const pluginB = {
            canvas3d: {
                camera: {
                    getSnapshot: vi.fn(() => snapshotB),
                    setState: setStateB,
                    state: { marker: 'b' },
                },
                requestDraw: requestDrawB,
            },
        };

        const viewer = {
            key: 'A',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: pluginA },
        } as any;

        const otherViewer = {
            key: 'B',
            moleculeAligned: { filename: '6xu8.cif' },
            moleculeAlignedTo: null,
            isMoleculeAlignedVisible: true,
            isMoleculeAlignedToVisible: true,
            handleFileInputButtonClick: vi.fn(),
            fileInputRef: { current: null },
            ref: { current: pluginB },
        } as any;

        const props = getLoadDataRowProps({
            viewer,
            otherViewer,
            molstar: {
                addRepresentation: addRepresentationA,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: pluginA },
            },
            otherMolstar: {
                addRepresentation: addRepresentationB,
                representationRefs: {},
                repIdMap: {},
                pluginRef: { current: pluginB },
            },
            realignedStructRefs: {},
            otherRealignedStructRefs: {},
            isMoleculeAlignedLoaded: true,
            isMoleculeAlignedToLoaded: true,
            viewerReady: true,
            otherViewerReady: true,
            representationType: 'spacefill',
            setRepresentationType: vi.fn(),
            colorsFile: { handleButtonClick: vi.fn(), inputRef: { current: null }, handleFileChange: vi.fn() },
            isMoleculeColoursLoaded: false,
            structureRef: 'ref-a',
            otherStructureRef: 'ref-b',
            selectedSubunit: 'All',
            setSelectedSubunit: vi.fn(),
            subunitZoomLabel: 'All',
            onSubunitHighlight: vi.fn(),
            subunitHighlightOn: false,
            subunitHighlightDisabled: false,
            onSubunitInspect: vi.fn(),
            subunitInspectOn: false,
            subunitInspectDisabled: false,
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            subunitToChainIds: new Map(),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            setSelectedChainId: vi.fn(),
            chainZoomLabel: 'Chain A',
            onChainHighlight: vi.fn(),
            chainHighlightOn: false,
            chainHighlightDisabled: false,
            onChainInspect: vi.fn(),
            chainInspectOn: false,
            chainInspectDisabled: false,
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
            selectedResidueIds: [],
            setSelectedResidueIds: vi.fn(),
            residueZoomLabel: '',
            onResidueHighlight: vi.fn(),
            residueHighlightOn: false,
            residueHighlightDisabled: true,
            onResidueInspect: vi.fn(),
            residueInspectOn: false,
            residueInspectDisabled: true,
            onResidueZoom: vi.fn(),
            residueZoomDisabled: true,
            zoomExtraRadius: 0,
            setZoomExtraRadius: vi.fn(),
            zoomMinRadius: 0,
            setZoomMinRadius: vi.fn(),
            fog: { enabled: false, near: 0, far: 100 },
            setFog: { setEnabled: vi.fn(), setNear: vi.fn(), setFar: vi.fn() },
            clipping: { minNear: 1, clipRadius: 100 },
            setClipping: { setMinNear: vi.fn(), setClipRadius: vi.fn() },
            updateFog: vi.fn(),
            handleFileChange: vi.fn(),
            Aligned: 'Aligned',
            allowedRepresentationTypes: ['spacefill'] as any,
            syncEnabled: true,
            realignedRepRefs: {},
            setRealignedRepRefs: vi.fn(),
            setRealignedStructRefs: vi.fn(),
        });

        await props.onAddRepresentationClick();

        expect(setStateA).toHaveBeenCalledWith(expect.objectContaining({
            position: snapshotA.position,
            target: snapshotA.target,
            up: snapshotA.up,
            radius: snapshotA.radius,
        }));
        expect(setStateB).toHaveBeenCalledWith(expect.objectContaining({
            position: snapshotB.position,
            target: snapshotB.target,
            up: snapshotB.up,
            radius: snapshotB.radius,
        }));
        expect(requestDrawA).toHaveBeenCalled();
        expect(requestDrawB).toHaveBeenCalled();
    });

    it('resets clipping to per-viewer defaults from getLoadDataRowProps', () => {
        const setMinNear = vi.fn();
        const setClipRadius = vi.fn();
        const updateFog = vi.fn();

        const props = getLoadDataRowProps({
            viewer: {
                key: 'A',
                moleculeAligned: { filename: '6xu8.cif' },
                moleculeAlignedTo: null,
                isMoleculeAlignedVisible: true,
                isMoleculeAlignedToVisible: true,
                handleFileInputButtonClick: vi.fn(),
                fileInputRef: { current: null },
                ref: { current: null },
            } as any,
            otherViewer: {
                key: 'B',
                moleculeAligned: { filename: '6xu8.cif' },
                moleculeAlignedTo: null,
                isMoleculeAlignedVisible: true,
                isMoleculeAlignedToVisible: true,
                handleFileInputButtonClick: vi.fn(),
                fileInputRef: { current: null },
                ref: { current: null },
            } as any,
            molstar: { addRepresentation: vi.fn(), representationRefs: {}, repIdMap: {}, pluginRef: { current: null } },
            otherMolstar: { addRepresentation: vi.fn(), representationRefs: {}, repIdMap: {}, pluginRef: { current: null } },
            realignedStructRefs: {},
            otherRealignedStructRefs: {},
            isMoleculeAlignedLoaded: true,
            isMoleculeAlignedToLoaded: true,
            viewerReady: true,
            otherViewerReady: true,
            representationType: 'spacefill',
            setRepresentationType: vi.fn(),
            colorsFile: { handleButtonClick: vi.fn(), inputRef: { current: null }, handleFileChange: vi.fn() },
            isMoleculeColoursLoaded: false,
            structureRef: 'ref-a',
            otherStructureRef: 'ref-b',
            selectedSubunit: 'All',
            setSelectedSubunit: vi.fn(),
            subunitZoomLabel: 'All',
            onSubunitHighlight: vi.fn(),
            subunitHighlightOn: false,
            subunitHighlightDisabled: false,
            onSubunitInspect: vi.fn(),
            subunitInspectOn: false,
            subunitInspectDisabled: false,
            onSubunitZoom: vi.fn(),
            subunitZoomDisabled: false,
            subunitToChainIds: new Map(),
            chainInfo: { chainLabels: new Map([['A', 'Chain A']]) },
            selectedChainId: 'A',
            setSelectedChainId: vi.fn(),
            chainZoomLabel: 'Chain A',
            onChainHighlight: vi.fn(),
            chainHighlightOn: false,
            chainHighlightDisabled: false,
            onChainInspect: vi.fn(),
            chainInspectOn: false,
            chainInspectDisabled: false,
            onChainZoom: vi.fn(),
            chainZoomDisabled: false,
            residueInfo: { residueLabels: new Map(), residueToAtomIds: {} },
            selectedResidueIds: [],
            setSelectedResidueIds: vi.fn(),
            residueZoomLabel: '',
            onResidueHighlight: vi.fn(),
            residueHighlightOn: false,
            residueHighlightDisabled: true,
            onResidueInspect: vi.fn(),
            residueInspectOn: false,
            residueInspectDisabled: true,
            onResidueZoom: vi.fn(),
            residueZoomDisabled: true,
            zoomExtraRadius: 0,
            setZoomExtraRadius: vi.fn(),
            zoomMinRadius: 0,
            setZoomMinRadius: vi.fn(),
            fog: { enabled: false, near: 0, far: 100 },
            setFog: { setEnabled: vi.fn(), setNear: vi.fn(), setFar: vi.fn() },
            clipping: { minNear: 2, clipRadius: 33 },
            clippingDefaults: { minNear: 0.6, clipRadius: 88 },
            setClipping: { setMinNear, setClipRadius },
            updateFog,
            handleFileChange: vi.fn(),
            Aligned: 'Aligned',
            allowedRepresentationTypes: ['spacefill'] as any,
            syncEnabled: false,
            realignedRepRefs: {},
            setRealignedRepRefs: vi.fn(),
            setRealignedStructRefs: vi.fn(),
        });

        props.onResetClipping();

        expect(setMinNear).toHaveBeenCalledWith(0.6);
        expect(setClipRadius).toHaveBeenCalledWith(88);
        expect(updateFog).toHaveBeenCalledWith(null, null, false, 0, 100, 0.6, 88);
    });
});