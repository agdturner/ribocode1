/**
 * Test suite for GeneralControls component.
 * 
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 * 
 * @author Andy Turner
 * @version 1.1.0
 * @lastModified 2026-12-03
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import GeneralControls, { idSuffix as generalControlsIdSuffix } from './GeneralControls';
import type { ViewerKey } from '../types/ribocode';
import { A, B } from '../constants/ribocode';
import 'bootstrap/dist/css/bootstrap.min.css';
import '../styles/bootstrap-custom.css';

describe('GeneralControls', () => {
  it('renders and responds to user input', () => {
    const setSyncEnabled = vi.fn();
    const handleRealignToChains = vi.fn();
    const handleRealignToResidues = vi.fn();
    const handleRealignToSubunits = vi.fn();
    const props = {
      viewerA: {},
      viewerB: {},
      activeViewer: 'A' as ViewerKey,
      syncEnabled: false,
      setSyncEnabled,
      syncDisabled: false,
      selectedChainIdAlignedTo: A,
      selectedChainIdAligned: B,
      chainRealignSummary: 'A, C -> B, D',
      realignmentExists: false,
      handleRealignToChains,
      canRealignToResidues: true,
      residueRealignmentExists: false,
      residueRealignSummary: '2 to 3',
      handleRealignToResidues,
      selectedSubunitAlignedTo: 'Large',
      selectedSubunitAligned: 'Small',
      subunitRealignmentExists: false,
      canRealignToSubunits: true,
      handleRealignToSubunits,
    };
    const { getByLabelText, getByRole, container, unmount } = render(<GeneralControls {...props} idPrefix="test-controls" />);
    // Check for root id
    const root = container.querySelector(`#test-controls-${generalControlsIdSuffix}`);
    expect(root).toBeInTheDocument();

    // Test SyncButton is rendered and toggles
    const syncButton = getByLabelText(/Sync/i);
    expect(syncButton).toBeInTheDocument();
    fireEvent.click(syncButton);
    expect(setSyncEnabled).toHaveBeenCalledWith(true);

    // Test realign button
    const realignBtn = getByRole('button', { name: /Align Chains: A, C -> B, D/i });
    fireEvent.click(realignBtn);
    expect(handleRealignToChains).toHaveBeenCalled();
    expect(realignBtn).not.toBeDisabled();

    const realignResidueBtn = getByRole('button', { name: /Align Residues: 2 to 3/i });
    fireEvent.click(realignResidueBtn);
    expect(handleRealignToResidues).toHaveBeenCalled();
    expect(realignResidueBtn).not.toBeDisabled();

    const realignSubunitBtn = getByRole('button', { name: /Align Subunits:/i });
    fireEvent.click(realignSubunitBtn);
    expect(handleRealignToSubunits).toHaveBeenCalled();
    expect(realignSubunitBtn).not.toBeDisabled();

    expect(container.querySelector('#test-controls-movie-btn')).toBeNull();

    // Test disabled state
    unmount();
    const { getByRole: getByRole2 } = render(
      <GeneralControls {...props} selectedChainIdAlignedTo="" />
    );
    expect(getByRole2('button', { name: /Align Chains/i })).toBeDisabled();
  });

  it('disables the sync select when syncDisabled is true', () => {
    const props = {
      viewerA: {},
      viewerB: {},
      activeViewer: 'A' as ViewerKey,
      syncEnabled: false,
      setSyncEnabled: vi.fn(),
      syncDisabled: true,
      selectedChainIdAlignedTo: A,
      selectedChainIdAligned: B,
      realignmentExists: false,
      handleRealignToChains: vi.fn(),
      canRealignToResidues: false,
      residueRealignmentExists: false,
      residueRealignSummary: '0 to 0',
      handleRealignToResidues: vi.fn(),
      selectedSubunitAlignedTo: 'Large',
      selectedSubunitAligned: 'Small',
      subunitRealignmentExists: false,
      canRealignToSubunits: true,
      handleRealignToSubunits: vi.fn(),
    };

    const { getByLabelText } = render(<GeneralControls {...props} />);
    expect(getByLabelText(/Sync/i)).toBeDisabled();
  });

  it('adds descriptive tooltips for general controls buttons', () => {
    const props = {
      viewerA: {},
      viewerB: {},
      activeViewer: 'A' as ViewerKey,
      syncEnabled: false,
      setSyncEnabled: vi.fn(),
      syncDisabled: false,
      selectedChainIdAlignedTo: A,
      selectedChainIdAligned: B,
      chainRealignSummary: 'A -> B',
      realignmentExists: false,
      handleRealignToChains: vi.fn(),
      canRealignToResidues: true,
      residueRealignmentExists: false,
      residueRealignSummary: '1 to 1',
      handleRealignToResidues: vi.fn(),
      selectedSubunitAlignedTo: 'Large',
      selectedSubunitAligned: 'Small',
      subunitRealignmentExists: false,
      canRealignToSubunits: true,
      handleRealignToSubunits: vi.fn(),
    };

    const { getByLabelText, getByRole } = render(<GeneralControls {...props} />);
    expect(getByLabelText(/Sync/i)).toHaveAttribute('title', expect.stringMatching(/synchronized camera/i));
    expect(getByRole('button', { name: /Align Subunits:/i })).toHaveAttribute('title', expect.stringMatching(/selected subunits/i));
    expect(getByRole('button', { name: /Align Chains:/i })).toHaveAttribute('title', expect.stringMatching(/selected chains/i));
    expect(getByRole('button', { name: /Align Residues:/i })).toHaveAttribute('title', expect.stringMatching(/selected residues/i));
  });

  it('explains disabled conditions in tooltips for general controls', () => {
    const props = {
      viewerA: {},
      viewerB: {},
      activeViewer: 'A' as ViewerKey,
      syncEnabled: false,
      setSyncEnabled: vi.fn(),
      syncDisabled: true,
      selectedChainIdAlignedTo: '',
      selectedChainIdAligned: '',
      realignmentExists: false,
      handleRealignToChains: vi.fn(),
      canRealignToResidues: false,
      residueRealignmentExists: false,
      residueRealignSummary: '0 to 0',
      handleRealignToResidues: vi.fn(),
      selectedSubunitAlignedTo: 'Large',
      selectedSubunitAligned: 'Small',
      subunitRealignmentExists: false,
      canRealignToSubunits: false,
      handleRealignToSubunits: vi.fn(),
    };

    const { getByLabelText, getByRole } = render(<GeneralControls {...props} />);
    expect(getByLabelText(/Sync/i)).toHaveAttribute(
      'title',
      'Disabled until both AlignedTo and Aligned datasets are loaded.'
    );
    expect(getByRole('button', { name: 'Align Subunits' })).toHaveAttribute(
      'title',
      'Disabled until compatible subunits are selected in both viewers.'
    );
    expect(getByRole('button', { name: 'Align Chains' })).toHaveAttribute(
      'title',
      'Disabled until one chain is selected in both AlignedTo and Aligned viewers.'
    );
    expect(getByRole('button', { name: 'Align Residues' })).toHaveAttribute(
      'title',
      'Disabled until compatible residues are selected in both viewers.'
    );
  });

  it('keeps disabled buttons hoverable so native title tooltips can appear', () => {
    const props = {
      viewerA: {},
      viewerB: {},
      activeViewer: 'A' as ViewerKey,
      syncEnabled: false,
      setSyncEnabled: vi.fn(),
      syncDisabled: true,
      selectedChainIdAlignedTo: '',
      selectedChainIdAligned: '',
      realignmentExists: false,
      handleRealignToChains: vi.fn(),
      canRealignToResidues: false,
      residueRealignmentExists: false,
      residueRealignSummary: '0 to 0',
      handleRealignToResidues: vi.fn(),
      selectedSubunitAlignedTo: 'Large',
      selectedSubunitAligned: 'Small',
      subunitRealignmentExists: false,
      canRealignToSubunits: false,
      handleRealignToSubunits: vi.fn(),
    };

    const { getByRole } = render(<GeneralControls {...props} />);
    const disabledAlignChainsButton = getByRole('button', { name: 'Align Chains' });

    expect(disabledAlignChainsButton).toBeDisabled();
    expect(getComputedStyle(disabledAlignChainsButton).pointerEvents).toBe('auto');
  });

  it('toggles the movie panel when residues are selected', () => {
    const onToggleMovie = vi.fn();
    const props = {
      viewerA: {}, viewerB: {}, activeViewer: 'A' as ViewerKey, syncEnabled: false, setSyncEnabled: vi.fn(), syncDisabled: false,
      selectedChainIdAlignedTo: A, selectedChainIdAligned: B, realignmentExists: false, handleRealignToChains: vi.fn(),
      canRealignToResidues: false, residueRealignmentExists: false, residueRealignSummary: '', handleRealignToResidues: vi.fn(),
      selectedSubunitAlignedTo: '', selectedSubunitAligned: '', subunitRealignmentExists: false, canRealignToSubunits: false,
      handleRealignToSubunits: vi.fn(), onToggleMovie,
    };
    const { getByRole, rerender } = render(<GeneralControls {...props} />);
    expect(getByRole('button', { name: 'Movie' })).toBeDisabled();
    expect(getByRole('button', { name: 'Movie' })).toHaveAttribute('title', 'Disabled until residues are selected in both viewers.');
    rerender(<GeneralControls {...props} canRealignToResidues />);
    const movie = getByRole('button', { name: 'Movie' });
    expect(movie).toHaveAttribute('id', 'generalcontrols-movie-btn');
    expect(movie).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(movie);
    expect(onToggleMovie).toHaveBeenCalledTimes(1);
    rerender(<GeneralControls {...props} movieOpen />);
    expect(getByRole('button', { name: 'Movie' })).toBeEnabled();
    expect(getByRole('button', { name: 'Movie' })).toHaveAttribute('aria-expanded', 'true');
    rerender(<GeneralControls {...props} movieOpen movieRunning canRealignToResidues />);
    expect(getByRole('button', { name: 'Movie' })).toBeDisabled();
  });
});
