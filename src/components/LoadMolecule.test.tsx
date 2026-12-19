/**
 * Test suite for LoadMolecule component.
 * 
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 * 
 * @author Andy Turner
 * @version 1.2.0
 * @lastModified 2026-11-26
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LoadDataRow, { idSuffix as loadMoleculeIdSuffix } from './LoadMolecule';
import { AllowedRepresentationType } from '../types/ribocode';

describe('LoadDataRow', () => {
    const baseProps = {
        viewerTitle: 'Viewer A',
        isLoaded: false,
        onFileInputClick: vi.fn(),
        fileInputRef: { current: null },
        onFileChange: vi.fn(),
        fileInputDisabled: false,
        fileInputLabel: 'Load AlignedTo',
        representationType: 'cartoon' as AllowedRepresentationType,
        onRepresentationTypeChange: vi.fn(),
        representationTypeDisabled: false,
        onAddColorsClick: vi.fn(),
        addColorsDisabled: false,
        colorsInputRef: { current: null },
        onColorsFileChange: vi.fn(),
        colorMode: 'chain' as const,
        onColorModeChange: vi.fn(),
        subunitToChainIds: new Map([
            ['All', new Set(['A', 'B'])],
            ['Large', new Set()],
            ['Small', new Set()],
            ['Other', new Set()],
        ]) as Map<import('../utils/subunit').RibosomeSubunitType, Set<string>>,
        selectedSubunit: '' as import('../utils/subunit').RibosomeSubunitSelection,
        onSelectSubunit: vi.fn(),
        subunitSelectDisabled: false,
        subunitZoomLabel: 'All',
        onSubunitHighlight: vi.fn(),
        subunitHighlightOn: false,
        subunitHighlightDisabled: false,
        onSubunitInspect: vi.fn(),
        subunitInspectOn: false,
        subunitInspectDisabled: false,
        onSubunitZoom: vi.fn(),
        subunitZoomDisabled: false,
        chainInfo: { chainLabels: new Map([['A', 'Chain A'], ['B', 'Chain B']]) },
        selectedChainId: 'A',
        onSelectChainId: vi.fn(),
        chainSelectDisabled: false,
        chainZoomLabel: 'Chain A',
        onChainHighlight: vi.fn(),
        chainHighlightOn: false,
        chainHighlightDisabled: false,
        onChainInspect: vi.fn(),
        chainInspectOn: false,
        chainInspectDisabled: false,
        onChainZoom: vi.fn(),
        chainZoomDisabled: false,
        residueInfo: { residueLabels: new Map([['1', { id: '1', name: 'Residue 1', compId: 'ALA', seqNumber: 1, insCode: '' }]]), residueToAtomIds: { '1': ['a1'] } },
        selectedResidueIds: ['1'],
        onSelectResidueIds: vi.fn(),
        residueSelectDisabled: false,
        residueZoomLabel: 'Residue 1',
        onResidueHighlight: vi.fn(),
        residueHighlightOn: false,
        residueHighlightDisabled: false,
        onResidueInspect: vi.fn(),
        residueInspectOn: false,
        residueInspectDisabled: false,
        onResidueZoom: vi.fn(),
        residueZoomDisabled: false,
        onAddRepresentationClick: vi.fn(),
        addRepresentationDisabled: false,
        fogEnabled: false,
        fogNear: 0.1,
        fogFar: 1.0,
        onFogEnabledChange: vi.fn(),
        onFogNearChange: vi.fn(),
        onFogFarChange: vi.fn(),
        clippingMinNear: 0.1,
        clippingRadius: 100,
        onClippingMinNearChange: vi.fn(),
        onClippingRadiusChange: vi.fn(),
        idPrefix: 'test-viewer-a',
    };

    it('renders viewer title and file input button', () => {
        const { container } = render(<LoadDataRow {...baseProps} />);
        // Check for root id
        const root = container.querySelector(`#${baseProps.idPrefix}-${loadMoleculeIdSuffix}`);
        expect(root).toBeInTheDocument();
        expect(screen.getByText('Viewer A')).toBeInTheDocument();
        const loadAlignedToButton = screen.getByRole('button', { name: 'Load AlignedTo' });
        expect(loadAlignedToButton).toBeInTheDocument();
        expect(loadAlignedToButton).toHaveAttribute('title', 'Load the AlignedTo reference structure file (.cif or .mmcif).');
        const representationToggle = document.getElementById('test-viewer-a-representation-controls-toggle-btn');
        expect(representationToggle).toBeInTheDocument();
        expect(representationToggle).toHaveClass('molstar-file-btn');
        expect(representationToggle).toHaveClass('molstar-advanced-controls-toggle');
    });

    it('renders a Load Aligned button tooltip when configured for Aligned viewer', () => {
        render(<LoadDataRow {...baseProps} fileInputLabel="Load Aligned" />);
        const loadAlignedButton = screen.getByRole('button', { name: 'Load Aligned' });
        expect(loadAlignedButton).toHaveAttribute('title', 'Load the Aligned structure file (.cif or .mmcif).');
    });

    it('shows an enablement tooltip when Load Aligned is disabled', () => {
        render(<LoadDataRow {...baseProps} fileInputLabel="Load Aligned" fileInputDisabled={true} />);
        const loadAlignedButton = screen.getByRole('button', { name: 'Load Aligned' });
        expect(loadAlignedButton).toHaveAttribute(
            'title',
            'Disabled until AlignedTo is loaded. Load AlignedTo first, then this button will be enabled.'
        );
    });

    it('calls onFileInputClick when file input button is clicked', () => {
        render(<LoadDataRow {...baseProps} />);
        fireEvent.click(screen.getByText('Load AlignedTo'));
        expect(baseProps.onFileInputClick).toHaveBeenCalled();
    });

    it('renders subunit, chain, and residue select controls', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} />);
        fireEvent.click(screen.getByText('Show Subunit Controls'));
        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(screen.getByText('Show Select 1'));
        fireEvent.click(screen.getByText('Show Residue Controls'));
        expect(screen.getByText('Chain A')).toBeInTheDocument();
        expect(screen.getByText('Residue 1')).toBeInTheDocument();
    });

    it('places the review panel after the subunit actions and hides it with the controls', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} subunitReview={<div>Review assignments</div>} />);
        expect(screen.queryByText('Review assignments')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Show Subunit Controls'));
        const review = screen.getByText('Review assignments');
        const inspect = document.getElementById('test-viewer-a-inspect-subunit-btn');
        const chainToggle = document.getElementById('test-viewer-a-chain-controls-toggle-btn');
        expect(inspect).not.toBeNull();
        expect(inspect!.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(review.compareDocumentPosition(chainToggle!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        fireEvent.click(screen.getByText('Hide Subunit Controls'));
        expect(screen.queryByText('Review assignments')).not.toBeInTheDocument();
    });

    it('disables subunit actions with no selection without filtering chains', () => {
        const { rerender } = render(<LoadDataRow {...baseProps} isLoaded={true} />);
        fireEvent.click(screen.getByText('Show Subunit Controls'));
        const selector = document.getElementById('test-viewer-a-subunit-select');
        expect(selector).toHaveValue('');
        expect(selector).toHaveAttribute('title', 'Choose a subunit selection.');
        for (const action of ['zoom', 'highlight', 'inspect']) {
            expect(document.getElementById(`test-viewer-a-${action}-subunit-btn`)).toBeDisabled();
        }
        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(screen.getByText('Show Select 1'));
        expect(screen.getByText('Chain A')).toBeInTheDocument();
        expect(screen.getByText('Chain B')).toBeInTheDocument();
        rerender(<LoadDataRow {...baseProps} isLoaded={true} selectedSubunit="Large" />);
        for (const action of ['zoom', 'highlight', 'inspect']) {
            expect(document.getElementById(`test-viewer-a-${action}-subunit-btn`)).not.toBeDisabled();
        }
    });

    it('shows residue type counts in representation controls when residue-type mode is active', () => {
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="residue-type"
                residueInfo={{
                    residueLabels: new Map([
                        ['1', { id: '1', name: 'ALA 1', compId: 'ALA', seqNumber: 1, insCode: '' }],
                        ['2', { id: '2', name: 'GLY 2', compId: 'GLY', seqNumber: 2, insCode: '' }],
                    ]),
                    residueToAtomIds: { '1': ['a1'], '2': ['a2'] }
                }}
                residueInfo2={{
                    residueLabels: new Map([
                        ['10', { id: '10', name: 'ALA 10', compId: 'ALA', seqNumber: 10, insCode: '' }],
                    ]),
                    residueToAtomIds: { '10': ['b1'] }
                }}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        expect(screen.getByText('Residue Types (all chains in loaded dataset)')).toBeInTheDocument();
        expect(screen.getAllByText('ALA (2)').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('GLY (1)').length).toBeGreaterThanOrEqual(1);
    });

    it('keeps selected chain actions outside Select subsection', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} />);

        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(document.getElementById('test-viewer-a-selected-chain-label')).toBeInTheDocument();
        expect(document.getElementById('test-viewer-a-chain-table-container')).toBeNull();

        fireEvent.click(screen.getByText('Show Select 1'));
        expect(document.getElementById('test-viewer-a-chain-table-container')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Hide Select 1'));
        expect(document.getElementById('test-viewer-a-selected-chain-label')).toBeInTheDocument();
        expect(document.getElementById('test-viewer-a-chain-table-container')).toBeNull();
        expect(document.getElementById('test-viewer-a-show-uniprot-accession')).toBeNull();
    });

    it('calls onAddColorsClick when Load is clicked in chain mode', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} />);
        fireEvent.click(screen.getByText('Show Representation Controls'));
        fireEvent.click(screen.getByText('Load'));
        expect(baseProps.onAddColorsClick).toHaveBeenCalled();
    });

    it('renders colour theme selector and notifies selection changes', () => {
        const onSelectedColorThemeNameChange = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorThemeOptions={[
                    { value: 'default', label: 'Default' },
                    { value: 'aligned-custom-1', label: 'Custom 1' },
                ]}
                selectedColorThemeName="default"
                onSelectedColorThemeNameChange={onSelectedColorThemeNameChange}
                removeColorThemeDisabled={true}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        const select = document.getElementById('test-viewer-a-chain-colour-theme-select') as HTMLSelectElement;
        expect(select).toBeInTheDocument();
        expect(select.value).toBe('default');

        fireEvent.change(select, { target: { value: 'aligned-custom-1' } });
        expect(onSelectedColorThemeNameChange).toHaveBeenCalledWith('aligned-custom-1');
    });

    it('supports representation colouring mode toggle callback', () => {
        const onColorModeChange = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="chain"
                onColorModeChange={onColorModeChange}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        const modeSelect = document.getElementById('test-viewer-a-color-mode-select') as HTMLSelectElement;
        expect(modeSelect).toBeInTheDocument();
        expect(modeSelect.value).toBe('chain');
        fireEvent.change(modeSelect, { target: { value: 'residue-type' } });
        expect(onColorModeChange).toHaveBeenCalledWith('residue-type');

    });

    it('renders editable residue type color mapping and applies selected residue color', () => {
        const onResidueTypeColorChange = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="residue-type"
                residueTypeColorsById={new Map([
                    ['ALA', '#AA0000'],
                    ['GLY', '#00AA00'],
                ])}
                onResidueTypeColorChange={onResidueTypeColorChange}
                residueInfo={{
                    residueLabels: new Map([
                        ['1', { id: '1', name: 'ALA 1', compId: 'ALA', seqNumber: 1, insCode: '' }],
                        ['2', { id: '2', name: 'GLY 2', compId: 'GLY', seqNumber: 2, insCode: '' }],
                    ]),
                    residueToAtomIds: { '1': ['a1'], '2': ['a2'] }
                }}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        const alaColor = document.getElementById('test-viewer-a-residue-type-color-ALA') as HTMLInputElement;
        const alaApply = document.getElementById('test-viewer-a-residue-type-color-ALA-apply-btn') as HTMLButtonElement;
        expect(alaColor).toBeInTheDocument();
        expect(alaApply).toBeInTheDocument();
        expect(alaApply.disabled).toBe(true);

        fireEvent.change(alaColor, { target: { value: '#112233' } });
        expect(alaApply.disabled).toBe(false);
        fireEvent.click(alaApply);
        expect(onResidueTypeColorChange).toHaveBeenCalledWith('ALA', '#112233');

        // Chain color editor is hidden in residue mode.
        expect(document.getElementById('test-viewer-a-chain-color-table-container')).toBeNull();
    });

    it('applies per-chain color from searchable chain editor when chain mode is active', () => {
        const onChainColorChange = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="chain"
                chainColorsById={new Map([
                    ['A', '#3366FF'],
                    ['B', '#00AA00'],
                ])}
                onChainColorChange={onChainColorChange}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        const search = document.getElementById('test-viewer-a-chain-color-table-search') as HTMLInputElement;
        expect(search).toBeInTheDocument();
        fireEvent.change(search, { target: { value: 'Chain A' } });

        const chainColorInput = document.getElementById('test-viewer-a-chain-color-A') as HTMLInputElement;
        expect(chainColorInput).toBeInTheDocument();
        expect(chainColorInput.value.toLowerCase()).toBe('#3366ff');

        fireEvent.change(chainColorInput, { target: { value: '#ff8800' } });
        expect(onChainColorChange).not.toHaveBeenCalled();

        const applyButton = document.getElementById('test-viewer-a-chain-color-A-apply-btn') as HTMLButtonElement;
        expect(applyButton).toBeInTheDocument();
        expect(applyButton.disabled).toBe(false);
        fireEvent.click(applyButton);
        expect(onChainColorChange).toHaveBeenCalledWith('A', '#ff8800');
    });

    it('calls onSaveColorTheme when save theme button is clicked', () => {
        const onSaveColorTheme = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorThemeOptions={[
                    { value: 'default', label: 'Default' },
                    { value: 'aligned-custom-1', label: 'Custom 1' },
                ]}
                selectedColorThemeName="aligned-custom-1"
                onSelectedColorThemeNameChange={vi.fn()}
                onSaveColorTheme={onSaveColorTheme}
                saveColorThemeDisabled={false}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        const saveButton = document.getElementById('test-viewer-a-save-chain-theme-btn') as HTMLButtonElement;
        expect(saveButton).toBeInTheDocument();
        expect(saveButton.disabled).toBe(false);
        fireEvent.click(saveButton);
        expect(onSaveColorTheme).toHaveBeenCalled();
    });

    it('calls onRemoveColorTheme when remove theme button is clicked', () => {
        const onRemoveColorTheme = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorThemeOptions={[
                    { value: 'default', label: 'Default' },
                    { value: 'aligned-custom-1', label: 'Custom 1' },
                ]}
                selectedColorThemeName="aligned-custom-1"
                onSelectedColorThemeNameChange={vi.fn()}
                onRemoveColorTheme={onRemoveColorTheme}
                removeColorThemeDisabled={false}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        const removeButton = document.getElementById('test-viewer-a-remove-chain-theme-btn') as HTMLButtonElement;
        expect(removeButton).toBeInTheDocument();
        expect(removeButton.disabled).toBe(false);
        fireEvent.click(removeButton);
        expect(onRemoveColorTheme).toHaveBeenCalled();
    });

    it('calls onAddRepresentationClick when + is clicked', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} />);
        fireEvent.click(screen.getByText('Show Representation Controls'));
        fireEvent.click(screen.getByLabelText('Add Representation'));
        expect(baseProps.onAddRepresentationClick).toHaveBeenCalled();
    });

    it('adds tooltips for representation controls in chain theme mode', () => {
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="chain"
                colorThemeOptions={[
                    { value: 'default', label: 'Default' },
                    { value: 'aligned-custom-1', label: 'Custom 1' },
                ]}
                selectedColorThemeName="aligned-custom-1"
                onSelectedColorThemeNameChange={vi.fn()}
                onSaveColorTheme={vi.fn()}
                saveColorThemeDisabled={false}
                onRemoveColorTheme={vi.fn()}
                removeColorThemeDisabled={false}
                chainColorsById={new Map([['A', '#3366FF']])}
                onChainColorChange={vi.fn()}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));

        expect(document.getElementById('test-viewer-a-representation-type')).toHaveAttribute(
            'title',
            'Choose the representation type to add, currently set to cartoon'
        );
        expect(screen.getByLabelText('Add Representation')).toHaveAttribute(
            'title',
            'Add a new representation using the selected representation type using the theme as below.'
        );
        expect(document.getElementById('test-viewer-a-color-mode-select')).toHaveAttribute(
            'title',
            'Choose whether representation themes are based on chain or residue type.'
        );
        expect(document.getElementById('test-viewer-a-chain-colour-theme-select')).toHaveAttribute(
            'title',
            'Select the active chain colour theme.'
        );
        expect(document.getElementById('test-viewer-a-remove-chain-theme-btn')).toHaveAttribute(
            'title',
            'Remove the selected chain colour theme.'
        );
        expect(document.getElementById('test-viewer-a-load-chain-colours-btn')).toHaveAttribute(
            'title',
            'Load a chain colour theme from .json, .csv, .tsv, or .txt with chain IDs mapped to colour values.'
        );
        expect(document.getElementById('test-viewer-a-save-chain-theme-btn')).toHaveAttribute(
            'title',
            'Save the current chain colour theme to a file.'
        );
        expect(document.getElementById('test-viewer-a-chain-color-table-search')).toHaveAttribute(
            'title',
            'Filter chain rows before editing chain colours.'
        );
        expect(document.getElementById('test-viewer-a-chain-color-A')).toHaveAttribute(
            'title',
            'Choose a new colour for chain A.'
        );
        expect(document.getElementById('test-viewer-a-chain-color-A-apply-btn')).toHaveAttribute(
            'title',
            'Disabled until chain A has an unsaved colour change.'
        );
    });

    it('adds tooltips for representation controls in residue theme mode', () => {
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="residue-type"
                colorThemeOptions={[
                    { value: 'default', label: 'Default' },
                    { value: 'aligned-residue-1', label: 'Residue 1' },
                ]}
                selectedColorThemeName="aligned-residue-1"
                onSelectedColorThemeNameChange={vi.fn()}
                onSaveColorTheme={vi.fn()}
                saveColorThemeDisabled={false}
                onRemoveColorTheme={vi.fn()}
                removeColorThemeDisabled={false}
                residueInfo={{
                    residueLabels: new Map([
                        ['1', { id: '1', name: 'ALA 1', compId: 'ALA', seqNumber: 1, insCode: '' }],
                    ]),
                    residueToAtomIds: { '1': ['a1'] }
                }}
            />
        );

        fireEvent.click(screen.getByText('Show Representation Controls'));
        expect(document.getElementById('test-viewer-a-residue-colour-theme-select')).toHaveAttribute(
            'title',
            'Select the active residue colour theme.'
        );
        expect(document.getElementById('test-viewer-a-remove-residue-theme-btn')).toHaveAttribute(
            'title',
            'Remove the selected residue colour theme.'
        );
        expect(document.getElementById('test-viewer-a-load-residue-colours-btn')).toHaveAttribute(
            'title',
            'Load a residue colour theme from .json, .csv, .tsv, or .txt with residue types mapped to colour values.'
        );
        expect(document.getElementById('test-viewer-a-save-residue-theme-btn')).toHaveAttribute(
            'title',
            'Save the current residue colour theme to a file.'
        );
    });

    it('renders grouped select and zoom toggles and keeps residue disabled without chain', () => {
        const { container, unmount } = render(<LoadDataRow {...baseProps} isLoaded={true} />);
        const controls = container.querySelector('.load-data-controls');
        expect(controls).toBeInTheDocument();

        const rowText = Array.from(controls!.children).map(el => (el.textContent || '').trim());
        const findRowIndex = (needle: string) => rowText.findIndex(text => text.includes(needle));

        const subunitToggleIndex = findRowIndex('Show Subunit Controls');
        const chainToggleIndex = findRowIndex('Show Chain Controls');
        const visibilityToggleIndex = findRowIndex('Show Visibility Controls');
        const repControlsToggleIndex = findRowIndex('Show Representation Controls');

        expect(repControlsToggleIndex).toBeGreaterThanOrEqual(0);
        expect(visibilityToggleIndex).toBeGreaterThan(repControlsToggleIndex);
        expect(subunitToggleIndex).toBeGreaterThan(repControlsToggleIndex);
        expect(chainToggleIndex).toBeGreaterThan(subunitToggleIndex);

        fireEvent.click(screen.getByText('Show Representation Controls'));
        expect(screen.getByText('Hide Representation Controls')).toBeInTheDocument();
        expect(screen.getByText('Load')).toBeInTheDocument();
        expect(screen.getByLabelText('Add Representation')).toBeInTheDocument();

        unmount();

        const { getByText } = render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId=""
            />
        );
        fireEvent.click(getByText('Show Chain Controls'));
        fireEvent.click(getByText('Show Select 1'));
        expect((getByText('Show Residue Controls') as HTMLButtonElement).disabled).toBe(true);
    });

    it('adds tooltips to Show/Hide control toggle buttons', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} />);

        const representationToggle = document.getElementById('test-viewer-a-representation-controls-toggle-btn');
        expect(representationToggle).toHaveAttribute('title', 'Show representation controls.');
        fireEvent.click(representationToggle as HTMLElement);
        expect(document.getElementById('test-viewer-a-representation-controls-toggle-btn'))
            .toHaveAttribute('title', 'Hide representation controls.');

        expect(document.getElementById('test-viewer-a-visibility-controls-toggle-btn'))
            .toHaveAttribute('title', 'Show visibility controls.');
        expect(document.getElementById('test-viewer-a-subunit-controls-toggle-btn'))
            .toHaveAttribute('title', 'Show subunit controls.');
        expect(document.getElementById('test-viewer-a-chain-controls-toggle-btn'))
            .toHaveAttribute('title', 'Show chain controls.');

        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(document.getElementById('test-viewer-a-select-chain-controls-toggle-btn'))
            .toHaveAttribute('title', 'Show Select 1 controls.');

        fireEvent.click(screen.getByText('Show Select 2'));
        expect(document.getElementById('test-viewer-a-residue2-controls-toggle-btn'))
            .toHaveAttribute('title', 'Disabled. Select a chain in Select 2 to enable residue controls.');
    });

    it('hides Select 2 until Select 1 has a chain, and keeps residue controls disabled without Select 1', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} selectedChainId="" />);

        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(document.getElementById('test-viewer-a-select-chain2-controls-toggle-btn')).toBeNull();
        expect(document.getElementById('test-viewer-a-selected-chain2-label')).toBeNull();

        fireEvent.click(screen.getByText('Show Select 1'));
        expect(document.getElementById('test-viewer-a-residue-controls-toggle-btn'))
            .toHaveAttribute('title', 'Disabled. Select a chain in Select 1 to enable residue controls.');
    });

    it('hides select and zoom controls when showSelectZoomControls is false', () => {
        const { queryByText } = render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                showSelectZoomControls={false}
            />
        );
        expect(queryByText('Select')).not.toBeInTheDocument();
        expect(queryByText('Zoom')).not.toBeInTheDocument();
        expect(queryByText('Selected 1: Chain A')).not.toBeInTheDocument();
        expect(queryByText('Zoom')).not.toBeInTheDocument();
        expect(queryByText('Select')).not.toBeInTheDocument();
        expect(document.getElementById('test-viewer-a-zoom-residue-btn')).toBeNull();
        expect(queryByText('Show Representation Controls')).toBeInTheDocument();
        expect(queryByText('Load Colours')).not.toBeInTheDocument();
        expect(queryByText(/Representation:/)).not.toBeInTheDocument();
    });

    it('calls subunit/chain/residue basic highlight, inspect, and zoom handlers when buttons are clicked', () => {
        render(<LoadDataRow {...baseProps} isLoaded={true} selectedSubunit="Large" subunitZoomLabel="Large" />);
        fireEvent.click(screen.getByText('Show Subunit Controls'));
        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(screen.getByText('Show Select 1'));
        fireEvent.click(screen.getByText('Show Residue Controls'));
        expect(document.getElementById('test-viewer-a-subunit-select')).toHaveAttribute(
            'title',
            'Choose the active subunit selection, currently set to Large.'
        );
        expect(document.getElementById('test-viewer-a-zoom-subunit-btn')).toHaveAttribute(
            'title',
            'Zoom to current subunit selection (Large).'
        );
        expect(document.getElementById('test-viewer-a-highlight-subunit-btn')).toHaveAttribute(
            'title',
            'Subunit highlight is Off. Click to turn it On.'
        );
        expect(document.getElementById('test-viewer-a-inspect-subunit-btn')).toHaveAttribute(
            'title',
            'Subunit inspect is Off. Click to turn it On.'
        );
        fireEvent.click(document.getElementById('test-viewer-a-zoom-subunit-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-highlight-subunit-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-inspect-subunit-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-zoom-chain-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-highlight-chain-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-inspect-chain-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-zoom-residue-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-highlight-residue-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-inspect-residue-btn') as HTMLButtonElement);
        expect(baseProps.onSubunitHighlight).toHaveBeenCalled();
        expect(baseProps.onSubunitInspect).toHaveBeenCalled();
        expect(baseProps.onSubunitZoom).toHaveBeenCalled();
        expect(baseProps.onChainHighlight).toHaveBeenCalled();
        expect(baseProps.onChainInspect).toHaveBeenCalled();
        expect(baseProps.onChainZoom).toHaveBeenCalled();
        expect(baseProps.onResidueHighlight).toHaveBeenCalled();
        expect(baseProps.onResidueInspect).toHaveBeenCalled();
        expect(baseProps.onResidueZoom).toHaveBeenCalled();
    });

    it('renders place controls and calls place handlers', () => {
        const onPlaceZoom = vi.fn();
        const onPlaceHighlight = vi.fn();
        const onPlaceInspect = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                placeControls={[
                    {
                        id: 'a-site',
                        label: 'A site',
                        description: 'Aminoacyl/arrival site',
                        chainIds: ['TA'],
                        strategy: 'label-heuristic',
                        confidence: 'medium',
                        evidence: ['Matched A-site label cues on chains: TA'],
                        onZoom: onPlaceZoom,
                        zoomDisabled: false,
                        onHighlight: onPlaceHighlight,
                        highlightOn: false,
                        highlightDisabled: false,
                        onInspect: onPlaceInspect,
                        inspectOn: false,
                        inspectDisabled: false,
                    },
                ]}
            />
        );

        fireEvent.click(screen.getByText('Show Place Controls'));
        fireEvent.click(document.getElementById('test-viewer-a-place-a-site-zoom-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-place-a-site-highlight-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-place-a-site-inspect-btn') as HTMLButtonElement);

        expect(onPlaceZoom).toHaveBeenCalled();
        expect(onPlaceHighlight).toHaveBeenCalled();
        expect(onPlaceInspect).toHaveBeenCalled();
        expect(screen.getByText('label-heuristic • medium')).toBeInTheDocument();
        expect(screen.getByText('Matched A-site label cues on chains: TA')).toBeInTheDocument();
    });

    it('renders translation component controls and calls handlers', () => {
        const onComponentZoom = vi.fn();
        const onComponentHighlight = vi.fn();
        const onComponentInspect = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                translationComponentControls={[
                    {
                        id: 'trna-chains',
                        label: 'tRNA chains',
                        description: 'Transfer RNA chains bound in the ribosome.',
                        chainIds: ['TA', 'TP'],
                        onZoom: onComponentZoom,
                        zoomDisabled: false,
                        onHighlight: onComponentHighlight,
                        highlightOn: false,
                        highlightDisabled: false,
                        onInspect: onComponentInspect,
                        inspectOn: false,
                        inspectDisabled: false,
                    },
                ]}
            />
        );

        fireEvent.click(screen.getByText('Show Translation Components Controls'));
        fireEvent.click(document.getElementById('test-viewer-a-translation-component-trna-chains-zoom-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-translation-component-trna-chains-highlight-btn') as HTMLButtonElement);
        fireEvent.click(document.getElementById('test-viewer-a-translation-component-trna-chains-inspect-btn') as HTMLButtonElement);

        expect(onComponentZoom).toHaveBeenCalled();
        expect(onComponentHighlight).toHaveBeenCalled();
        expect(onComponentInspect).toHaveBeenCalled();
    });

    it('renders long loaded filenames in the wrapping label element', () => {
        const veryLongFilename = 'very_long_dataset_name_that_should_wrap_across_multiple_lines_in_the_column_layout_for_stability_and_readability_1234567890.cif';
        const { container } = render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                loadedFilename={veryLongFilename}
            />
        );
        const label = container.querySelector(`#${baseProps.idPrefix}-filename-label`) as HTMLDivElement | null;
        expect(label).toBeInTheDocument();
        expect(label).toHaveTextContent(veryLongFilename);
        expect(label).toHaveClass('loaded-filename');
    });

    it('renders inspect toggles as On when corresponding props are true', () => {
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                chainInspectOn={true}
                residueInspectOn={true}
                subunitInspectOn={true}
            />
        );

        fireEvent.click(screen.getByText('Show Subunit Controls'));
        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(screen.getByText('Show Select 1'));
        fireEvent.click(screen.getByText('Show Residue Controls'));

        expect(document.getElementById('test-viewer-a-inspect-subunit-btn')).toHaveTextContent('Inspect: On');
        expect(document.getElementById('test-viewer-a-inspect-chain-btn')).toHaveTextContent('Inspect: On');
        expect(document.getElementById('test-viewer-a-inspect-residue-btn')).toHaveTextContent('Inspect: On');
    });

    it('supports selection display mode and dim-unselected controls', () => {
        const onSelectionDisplayModeChange = vi.fn();
        const onDimUnselectedChange = vi.fn();
        const onDimUnselectedStrengthChange = vi.fn();

        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="chain"
                selectionDisplayMode="overlay"
                onSelectionDisplayModeChange={onSelectionDisplayModeChange}
                dimUnselected={false}
                onDimUnselectedChange={onDimUnselectedChange}
                dimUnselectedStrength={0.4}
                onDimUnselectedStrengthChange={onDimUnselectedStrengthChange}
            />
        );

        expect(document.getElementById('test-viewer-a-selection-display-mode')).toBeNull();
        expect(document.getElementById('test-viewer-a-dim-unselected-toggle-btn')).toBeNull();
        expect(document.getElementById('test-viewer-a-dim-unselected-strength')).toBeNull();

        fireEvent.click(screen.getByText('Show Visibility Controls'));

        const modeSelect = document.getElementById('test-viewer-a-selection-display-mode') as HTMLSelectElement;
        const dimToggle = document.getElementById('test-viewer-a-dim-unselected-toggle-btn') as HTMLButtonElement;
        const dimStrength = document.getElementById('test-viewer-a-dim-unselected-strength') as HTMLInputElement;
        const zoomExtraRadius = document.getElementById('test-viewer-a-zoom-extra-radius') as HTMLInputElement;
        const zoomMinRadius = document.getElementById('test-viewer-a-zoom-min-radius') as HTMLInputElement;

        expect(modeSelect).toBeInTheDocument();
        expect(modeSelect).toHaveAttribute('title', 'Choose how highlights are displayed, currently set to overlay.');
        expect(modeSelect.value).toBe('overlay');
        fireEvent.change(modeSelect, { target: { value: 'halo' } });
        expect(onSelectionDisplayModeChange).toHaveBeenCalledWith('halo');

        expect(dimToggle).toBeInTheDocument();
        expect(dimToggle).toHaveAttribute(
            'title',
            'Dim unselected is currently Off. Turn it On to grey and adjust the opacity of unselected atoms/residues while keeping selected subunits/chains emphasized.'
        );
        expect(dimToggle).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(dimToggle);
        expect(onDimUnselectedChange).toHaveBeenCalledWith(true);

        expect(dimStrength).toBeInTheDocument();
        expect(dimStrength).toHaveAttribute('title', 'Disabled until Dim unselected is turned On.');
        expect(dimStrength.disabled).toBe(true);
        fireEvent.change(dimStrength, { target: { value: '70' } });
        expect(onDimUnselectedStrengthChange).toHaveBeenCalledWith(0.7);

        expect(zoomExtraRadius).toBeInTheDocument();
        expect(zoomExtraRadius).toHaveAttribute(
            'title',
            'Adjust extraRadius padding used when zooming to selections.'
        );
        expect(zoomMinRadius).toBeInTheDocument();
        expect(zoomMinRadius).toHaveAttribute(
            'title',
            'Adjust the minimum zoom radius used when zooming to selections.'
        );
    });

    it('describes dimming scope using selected residues when Theme Type is residue', () => {
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                colorMode="residue-type"
                dimUnselected={false}
            />
        );

        fireEvent.click(screen.getByText('Show Visibility Controls'));
        const dimToggle = document.getElementById('test-viewer-a-dim-unselected-toggle-btn') as HTMLButtonElement;
        expect(dimToggle).toHaveAttribute(
            'title',
            'Dim unselected is currently Off. Turn it On to grey and adjust the opacity of unselected atoms/residues while keeping selected subunits/chains/residues emphasized.'
        );
    });

    it('supports residue quick actions and residue-type toggles', () => {
        const onSelectResidueIds = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedResidueIds={['1']}
                onSelectResidueIds={onSelectResidueIds}
                residueInfo={{
                    residueLabels: new Map([
                        ['1', { id: '1', name: 'ALA 1', compId: 'ALA', seqNumber: 1, insCode: '' }],
                        ['2', { id: '2', name: 'ALA 2', compId: 'ALA', seqNumber: 2, insCode: '' }],
                        ['3', { id: '3', name: 'GLY 3', compId: 'GLY', seqNumber: 3, insCode: '' }],
                    ]),
                    residueToAtomIds: { '1': ['a1'], '2': ['a2'], '3': ['a3'] },
                }}
                residueCommonIds={['2', '3']}
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(screen.getByText('Show Select 1'));
        expect(document.getElementById('test-viewer-a-chain-table-search')).toHaveAttribute(
            'title',
            'Select a chain for Select 1.'
        );
        expect(document.getElementById('test-viewer-a-zoom-chain-btn')).toHaveAttribute(
            'title',
            'Zoom to the current Select 1 chain selection (Chain A).'
        );
        expect(document.getElementById('test-viewer-a-highlight-chain-btn')).toHaveAttribute(
            'title',
            'Select 1 chain highlight is Off. Click to turn it On.'
        );
        expect(document.getElementById('test-viewer-a-inspect-chain-btn')).toHaveAttribute(
            'title',
            'Select 1 chain inspect is Off. Click to turn it On.'
        );
        fireEvent.click(screen.getByText('Show Residue Controls'));
        expect(document.getElementById('test-viewer-a-residue-select')).toHaveAttribute(
            'title',
            'Select one or more residues for Select 1.'
        );
        expect(document.getElementById('test-viewer-a-residue-select-all-btn')).toHaveAttribute(
            'title',
            'Select all residues for Select 1.'
        );
        expect(document.getElementById('test-viewer-a-residue-clear-selection-btn')).toHaveAttribute(
            'title',
            'Clear the current residue selection for Select 1.'
        );
        expect(document.getElementById('test-viewer-a-residue-invert-selection-btn')).toHaveAttribute(
            'title',
            'Invert the current residue selection for Select 1.'
        );
        expect(document.getElementById('test-viewer-a-residue-select-common-btn')).toHaveAttribute(
            'title',
            'Select residues shared between Select 1 and the other selection.'
        );
        expect(document.getElementById('test-viewer-a-residue-type-toggle-ALA-btn')).toHaveAttribute(
            'title',
            'Select ALA residues, keeping other selected residues.'
        );
        expect(document.getElementById('test-viewer-a-residue-type-toggle-ALA-btn')).toHaveTextContent('Select');
        expect(document.getElementById('test-viewer-a-residue-type-details-ALA-btn')).toHaveAttribute(
            'title',
            'Show ALA residue details for Select 1.'
        );
        expect(document.getElementById('test-viewer-a-zoom-residue-btn')).toHaveAttribute(
            'title',
            'Zoom to the current Select 1 residue selection (Residue 1).'
        );
        expect(document.getElementById('test-viewer-a-highlight-residue-btn')).toHaveAttribute(
            'title',
            'Select 1 residue highlight is Off. Click to turn it On.'
        );
        expect(document.getElementById('test-viewer-a-inspect-residue-btn')).toHaveAttribute(
            'title',
            'Select 1 residue inspect is Off. Click to turn it On.'
        );
        expect(screen.getAllByText('ALA (2)').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('GLY (1)').length).toBeGreaterThanOrEqual(1);

        fireEvent.click(document.getElementById('test-viewer-a-residue-select-all-btn') as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenLastCalledWith(['1', '2', '3']);

        fireEvent.click(document.getElementById('test-viewer-a-residue-invert-selection-btn') as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenLastCalledWith(['2', '3']);

        fireEvent.click(document.getElementById('test-viewer-a-residue-select-common-btn') as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenLastCalledWith(['2', '3']);

        fireEvent.click(document.getElementById('test-viewer-a-residue-type-toggle-ALA-btn') as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenLastCalledWith(['1', '2']);

        fireEvent.click(document.getElementById('test-viewer-a-residue-type-details-ALA-btn') as HTMLButtonElement);
        expect(document.getElementById('test-viewer-a-residue-type-details-ALA-panel')).toBeInTheDocument();
        const alaResidue1Checkbox = document.getElementById('test-viewer-a-residue-type-ALA-residue-1-chk') as HTMLInputElement;
        const alaResidue2Checkbox = document.getElementById('test-viewer-a-residue-type-ALA-residue-2-chk') as HTMLInputElement;
        expect(alaResidue1Checkbox.checked).toBe(true);
        expect(alaResidue2Checkbox.checked).toBe(false);
        expect(alaResidue1Checkbox.closest('label')?.getAttribute('title')).toMatch(/^Clear .+, keeping other selected residues\.$/);
        expect(alaResidue2Checkbox.closest('label')?.getAttribute('title')).toMatch(/^Select .+, keeping other selected residues\.$/);
        fireEvent.click(alaResidue2Checkbox);
        expect(onSelectResidueIds).toHaveBeenLastCalledWith(['1', '2']);
    });

    it('supports independent chain-2 controls and combined zoom', () => {
        const onSelectChainId2 = vi.fn();
        const onChainZoom2 = vi.fn();
        const onCombinedSelectionZoom = vi.fn();
        const onShowUniprotAccessionInChainLabelsChange = vi.fn();
        const onSelectResidueIds2 = vi.fn();
        const onResidueZoom2 = vi.fn();

        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId2="B"
                onSelectChainId2={onSelectChainId2}
                onChainZoom2={onChainZoom2}
                chainZoomLabel2="Chain B"
                chainZoomDisabled2={false}
                onCombinedSelectionZoom={onCombinedSelectionZoom}
                combinedSelectionZoomDisabled={false}
                onShowUniprotAccessionInChainLabelsChange={onShowUniprotAccessionInChainLabelsChange}
                residueInfo2={{
                    residueLabels: new Map([
                        ['10', { id: '10', name: 'Residue 10', compId: 'GLY', seqNumber: 10, insCode: '' }],
                    ]),
                    residueToAtomIds: { '10': ['a10'] },
                }}
                selectedResidueIds2={['10']}
                onSelectResidueIds2={onSelectResidueIds2}
                residueCommonIds2={['10']}
                residueZoomLabel2="Residue 10"
                onResidueZoom2={onResidueZoom2}
                residueZoomDisabled2={false}
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(document.getElementById('test-viewer-a-zoom-combined-selection-btn')).toHaveAttribute(
            'title',
            'Zoom to the current combined selection across selected chains.'
        );
        expect(document.getElementById('test-viewer-a-highlight-combined-selection-btn')).toHaveAttribute(
            'title',
            'Disabled until combined-selection highlighting is available.'
        );
        expect(document.getElementById('test-viewer-a-inspect-combined-selection-btn')).toHaveAttribute(
            'title',
            'Disabled until combined-selection inspection is available.'
        );
        expect(document.getElementById('test-viewer-a-show-uniprot-accession')).toHaveAttribute(
            'title',
            'UniProt accessions in chain labels are On. Click to turn them Off.'
        );
        fireEvent.click(screen.getByText('Show Select 2'));
        expect(document.getElementById('test-viewer-a-chain2-chain-table-search')).toHaveAttribute(
            'title',
            'Select a chain for Select 2.'
        );
        expect(document.getElementById('test-viewer-a-zoom-chain2-btn')).toHaveAttribute(
            'title',
            'Zoom to the current Select 2 chain selection (Chain B).'
        );
        expect(document.getElementById('test-viewer-a-highlight-chain2-btn')).toHaveAttribute(
            'title',
            'Disabled until Select 2 chain highlighting is available.'
        );
        expect(document.getElementById('test-viewer-a-inspect-chain2-btn')).toHaveAttribute(
            'title',
            'Disabled until Select 2 chain inspection is available.'
        );
        fireEvent.click(document.querySelector('[data-testid="test-viewer-a-chain2-chain-table-row-B"]') as HTMLTableRowElement);
        expect(onSelectChainId2).toHaveBeenCalledWith('B');

        fireEvent.click(document.getElementById('test-viewer-a-zoom-chain2-btn') as HTMLButtonElement);
        expect(onChainZoom2).toHaveBeenCalled();

        fireEvent.click(document.getElementById('test-viewer-a-zoom-combined-selection-btn') as HTMLButtonElement);
        expect(onCombinedSelectionZoom).toHaveBeenCalled();

        fireEvent.click(screen.getAllByText('Show Residue Controls')[0]);
        fireEvent.click(document.getElementById('test-viewer-a-zoom-residue2-btn') as HTMLButtonElement);
        expect(onResidueZoom2).toHaveBeenCalled();

        fireEvent.click(document.getElementById('test-viewer-a-residue2-select-common-btn') as HTMLButtonElement);
        expect(onSelectResidueIds2).toHaveBeenCalled();
    });

    it('shows Select 3 controls only when Select 2 has a chain and supports Select 3 actions', () => {
        const onSelectChainId3 = vi.fn();
        const onChainZoom3 = vi.fn();
        const onSelectResidueIds3 = vi.fn();
        const onResidueZoom3 = vi.fn();
        const onAdditionalSelectedChainIdsChange = vi.fn();

        const { rerender } = render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId2=""
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(document.getElementById('test-viewer-a-select-chain3-controls-toggle-btn')).toBeNull();
        expect(document.getElementById('test-viewer-a-selected-chain3-label')).toBeNull();

        rerender(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId2="B"
                chainInfo={{ chainLabels: new Map([['A', 'Chain A'], ['B', 'Chain B'], ['C', 'Chain C'], ['D', 'Chain D']]) }}
                selectedChainId3="C"
                onSelectChainId3={onSelectChainId3}
                chainZoomLabel3="Chain C"
                onChainZoom3={onChainZoom3}
                chainZoomDisabled3={false}
                onAdditionalSelectedChainIdsChange={onAdditionalSelectedChainIdsChange}
                residueInfo3={{
                    residueLabels: new Map([
                        ['30', { id: '30', name: 'Residue 30', compId: 'ALA', seqNumber: 30, insCode: '' }],
                    ]),
                    residueToAtomIds: { '30': ['a30'] },
                }}
                selectedResidueIds3={['30']}
                onSelectResidueIds3={onSelectResidueIds3}
                residueCommonIds3={['30']}
                residueZoomLabel3="Residue 30"
                onResidueZoom3={onResidueZoom3}
                residueZoomDisabled3={false}
            />
        );

        fireEvent.click(screen.getByText('Show Select 3'));
        expect(document.getElementById('test-viewer-a-chain3-chain-table-search')).toHaveAttribute(
            'title',
            'Select a chain for Select 3.'
        );
        fireEvent.click(document.querySelector('[data-testid="test-viewer-a-chain3-chain-table-row-C"]') as HTMLTableRowElement);
        expect(onSelectChainId3).toHaveBeenCalledWith('C');
        fireEvent.click(document.getElementById('test-viewer-a-zoom-chain3-btn') as HTMLButtonElement);
        expect(onChainZoom3).toHaveBeenCalled();

        fireEvent.click(screen.getAllByText('Show Residue Controls')[0]);
        fireEvent.click(document.getElementById('test-viewer-a-zoom-residue3-btn') as HTMLButtonElement);
        expect(onResidueZoom3).toHaveBeenCalled();
        fireEvent.click(document.getElementById('test-viewer-a-residue3-select-common-btn') as HTMLButtonElement);
        expect(onSelectResidueIds3).toHaveBeenCalled();

        expect(document.getElementById('test-viewer-a-select-chain4-controls-toggle-btn')).toHaveAttribute(
            'title',
            'Show Select 4 controls.'
        );
        fireEvent.click(document.getElementById('test-viewer-a-select-chain4-controls-toggle-btn') as HTMLButtonElement);
        fireEvent.click(document.querySelector('[data-testid="test-viewer-a-chain4-chain-table-row-D"]') as HTMLTableRowElement);
        expect(onAdditionalSelectedChainIdsChange).toHaveBeenCalledWith(['D']);
    });

    it('moves occupied slots and disables moves at their boundaries', () => {
        const onMoveChainSelection = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId="A"
                selectedChainId2="B"
                selectedChainId3="C"
                additionalSelectedChainIds={['D', 'E']}
                chainInfo={{ chainLabels: new Map([['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['E', 'E'], ['F', 'F']]) }}
                onMoveChainSelection={onMoveChainSelection}
            />
        );
        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(screen.getByRole('button', { name: 'Move Select 1 up' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Move Select 5 down' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Move Select 6 up' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Move Select 1 down' }));
        fireEvent.click(screen.getByRole('button', { name: 'Move Select 4 up' }));
        fireEvent.click(screen.getByRole('button', { name: 'Move Select 5 up' }));
        expect(onMoveChainSelection.mock.calls).toEqual([[0, 1], [3, -1], [4, -1]]);
    });

    it.each([
        { slot: 4, extraChains: ['D'] },
        { slot: 5, extraChains: ['D', 'E'] },
    ])('provides residue controls for a selected chain in Select $slot', ({ slot, extraChains }) => {
        const onSelectResidueIds = vi.fn();
        const onZoom = vi.fn();
        const onHighlight = vi.fn();
        const onInspect = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId="A"
                selectedChainId2="B"
                selectedChainId3="C"
                chainInfo={{ chainLabels: new Map([['A', 'Chain A'], ['B', 'Chain B'], ['C', 'Chain C'], ['D', 'Chain D'], ['E', 'Chain E']]) }}
                additionalSelectedChainIds={extraChains}
                onAdditionalSelectedChainIdsChange={vi.fn()}
                additionalResidueControls={extraChains.map(() => ({
                    residueInfo: baseProps.residueInfo,
                    selectedResidueIds: ['1'],
                    onSelectResidueIds,
                    commonResidueIds: ['1'],
                    onZoom,
                    onHighlight,
                    highlightOn: false,
                    onInspect,
                    inspectOn: false,
                    visible: true,
                }))}
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(document.getElementById(`test-viewer-a-select-chain${slot}-controls-toggle-btn`) as HTMLButtonElement);
        const residueToggle = document.getElementById(`test-viewer-a-residue${slot}-controls-toggle-btn`);
        expect(residueToggle).toBeEnabled();
        fireEvent.click(residueToggle as HTMLButtonElement);
        expect(document.getElementById(`test-viewer-a-residue${slot}-select`)).toBeInTheDocument();
        fireEvent.click(document.getElementById(`test-viewer-a-residue${slot}-clear-selection-btn`) as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenCalledWith([]);
        fireEvent.click(document.getElementById(`test-viewer-a-residue${slot}-select-all-btn`) as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenCalledWith(['1']);
        fireEvent.click(document.getElementById(`test-viewer-a-residue${slot}-select-common-btn`) as HTMLButtonElement);
        expect(onSelectResidueIds).toHaveBeenCalledWith(['1']);
        fireEvent.click(document.getElementById(`test-viewer-a-zoom-residue${slot}-btn`) as HTMLButtonElement);
        fireEvent.click(document.getElementById(`test-viewer-a-highlight-residue${slot}-btn`) as HTMLButtonElement);
        fireEvent.click(document.getElementById(`test-viewer-a-inspect-residue${slot}-btn`) as HTMLButtonElement);
        expect(onZoom).toHaveBeenCalledTimes(1);
        expect(onHighlight).toHaveBeenCalledTimes(1);
        expect(onInspect).toHaveBeenCalledTimes(1);
    });

    it('recursively shows Select 5 after Select 4 is populated', () => {
        const onAdditionalSelectedChainIdsChange = vi.fn();
        const { rerender } = render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId="A"
                selectedChainId2="B"
                selectedChainId3="C"
                chainInfo={{ chainLabels: new Map([['A', 'Chain A'], ['B', 'Chain B'], ['C', 'Chain C'], ['D', 'Chain D'], ['E', 'Chain E']]) }}
                additionalSelectedChainIds={[]}
                onAdditionalSelectedChainIdsChange={onAdditionalSelectedChainIdsChange}
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        expect(document.getElementById('test-viewer-a-select-chain4-controls-toggle-btn')).toBeInTheDocument();
        expect(document.getElementById('test-viewer-a-select-chain5-controls-toggle-btn')).toBeNull();

        rerender(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId="A"
                selectedChainId2="B"
                selectedChainId3="C"
                chainInfo={{ chainLabels: new Map([['A', 'Chain A'], ['B', 'Chain B'], ['C', 'Chain C'], ['D', 'Chain D'], ['E', 'Chain E']]) }}
                additionalSelectedChainIds={['D']}
                onAdditionalSelectedChainIdsChange={onAdditionalSelectedChainIdsChange}
            />
        );

        expect(document.getElementById('test-viewer-a-select-chain5-controls-toggle-btn')).toBeInTheDocument();
    });

    it('clears downstream dynamic selections when an earlier dynamic slot is cleared', () => {
        const onAdditionalSelectedChainIdsChange = vi.fn();
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId="A"
                selectedChainId2="B"
                selectedChainId3="C"
                chainInfo={{ chainLabels: new Map([['A', 'Chain A'], ['B', 'Chain B'], ['C', 'Chain C'], ['D', 'Chain D'], ['E', 'Chain E']]) }}
                additionalSelectedChainIds={['D', 'E']}
                onAdditionalSelectedChainIdsChange={onAdditionalSelectedChainIdsChange}
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(document.getElementById('test-viewer-a-clear-chain4-selection-btn') as HTMLButtonElement);
        expect(onAdditionalSelectedChainIdsChange).toHaveBeenCalledWith([]);
    });

    it('explains disabled Select Shared tooltips for Select 1 and Select 2', () => {
        render(
            <LoadDataRow
                {...baseProps}
                isLoaded={true}
                selectedChainId="A"
                selectedChainId2="B"
                residueCommonIds={[]}
                residueCommonIds2={[]}
                residueInfo={{
                    residueLabels: new Map([
                        ['1', { id: '1', name: 'ALA 1', compId: 'ALA', seqNumber: 1, insCode: '' }],
                    ]),
                    residueToAtomIds: { '1': ['a1'] },
                }}
                residueInfo2={{
                    residueLabels: new Map([
                        ['10', { id: '10', name: 'GLY 10', compId: 'GLY', seqNumber: 10, insCode: '' }],
                    ]),
                    residueToAtomIds: { '10': ['a10'] },
                }}
                selectedResidueIds2={['10']}
                onSelectResidueIds2={vi.fn()}
            />
        );

        fireEvent.click(screen.getByText('Show Chain Controls'));
        fireEvent.click(screen.getByText('Show Select 1'));
        fireEvent.click(screen.getByText('Show Residue Controls'));
        expect(document.getElementById('test-viewer-a-residue-select-common-btn')).toHaveAttribute(
            'title',
            'Disabled until matching chains are selected in both AlignedTo and Aligned views and shared residues are available for Select 1.'
        );

        fireEvent.click(screen.getByText('Show Select 2'));
        fireEvent.click(screen.getAllByText('Show Residue Controls')[0]);
        expect(document.getElementById('test-viewer-a-residue2-select-common-btn')).toHaveAttribute(
            'title',
            'Disabled until matching chains are selected in both AlignedTo and Aligned views and shared residues are available for Select 2.'
        );
    });
});
