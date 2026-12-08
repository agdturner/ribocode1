/**
 * General controls for cross-viewer actions such as sync and realignment.
 * 
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 * 
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-04-24
 * @see https://github.com/ribocode-slola/ribocode1
 */
import React from 'react';
import SyncButton from './buttons/Sync';
import { idSuffix as syncSelectIdSuffix } from './buttons/Sync';
import type { ViewerKey } from '../types/ribocode';

/**
 * Suffix for the GeneralControls root id, used for consistent id construction in code and tests.
 */
export const idSuffix = 'general-controls';

/**
 * Define the props for the GeneralControls component.
 * @typedef {Object} GeneralControlsProps
 * @property {Object} viewerA - Reference to viewer A.
 * @property {Object} viewerB - Reference to viewer B.
 * @property {string} activeViewer - Key of the currently active viewer ('A' or 'B').
 * @property {boolean} syncEnabled - Whether synchronization between viewers is enabled.
 * @property {function} setSyncEnabled - Function to toggle synchronization between viewers.
 * @property {string} selectedChainIdAlignedTo - ID of the selected chain in the aligned-to molecule.
 * @property {string} selectedChainIdAligned - ID of the selected chain in the aligned molecule.
 * @property {boolean} realignmentExists - Whether a realignment already exists for the selected chains.
 * @property {function} handleRealignToChains - Function to trigger realignment based on selected chains.
 * @property {boolean} movieOpen - Whether the residue tour movie panel is open.
 * @property {boolean} movieRunning - Whether a movie preview or export is running.
 * @property {function} onToggleMovie - Function to open or close the residue tour movie panel.
 */
interface GeneralControlsProps {
  viewerA: any;
  viewerB: any;
  activeViewer: ViewerKey;
  syncEnabled: boolean;
  syncSuspend?: boolean;
  setSyncEnabled: (v: boolean) => void;
  syncDisabled: boolean;
  sessionMenu?: React.ReactNode;
  selectedChainIdAlignedTo: string;
  selectedChainIdAligned: string;
  chainRealignSummary?: string;
  realignmentExists: boolean;
  handleRealignToChains: () => void;
  canRealignToResidues: boolean;
  residueRealignmentExists: boolean;
  residueRealignSummary: string;
  handleRealignToResidues: () => void;
  selectedSubunitAlignedTo: string;
  selectedSubunitAligned: string;
  subunitRealignmentExists: boolean;
  canRealignToSubunits: boolean;
  handleRealignToSubunits: () => void;
  movieOpen?: boolean;
  movieRunning?: boolean;
  onToggleMovie?: () => void;
  idPrefix?: string;
}

const getSyncTitle = (disabled: boolean): string =>
  disabled
    ? 'Disabled until both AlignedTo and Aligned datasets are loaded.'
    : 'Toggle synchronized camera movement between viewers.';

const getSubunitAlignTitle = (canRealignToSubunits: boolean, subunitRealignmentExists: boolean): string => {
  if (subunitRealignmentExists) {
    return 'Disabled because these subunits are already aligned.';
  }
  if (!canRealignToSubunits) {
    return 'Disabled until compatible subunits are selected in both viewers.';
  }
  return 'Align the Aligned dataset to the AlignedTo dataset using selected subunits.';
};

const getChainAlignTitle = (
  selectedChainIdAlignedTo: string,
  selectedChainIdAligned: string,
  realignmentExists: boolean
): string => {
  if (realignmentExists) {
    return 'Disabled because these chains are already aligned.';
  }
  if (!selectedChainIdAlignedTo || !selectedChainIdAligned) {
    return 'Disabled until one chain is selected in both AlignedTo and Aligned viewers.';
  }
  return 'Align the Aligned dataset to the AlignedTo dataset using selected chains.';
};

const getResidueAlignTitle = (canRealignToResidues: boolean, residueRealignmentExists: boolean): string => {
  if (residueRealignmentExists) {
    return 'Disabled because these residues are already aligned.';
  }
  if (!canRealignToResidues) {
    return 'Disabled until compatible residues are selected in both viewers.';
  }
  return 'Align the Aligned dataset to the AlignedTo dataset using selected residues.';
};

const getMovieTitle = (canRealignToResidues: boolean, movieOpen: boolean, movieRunning: boolean): string => {
  if (movieRunning) return 'Disabled while a movie is previewing or exporting.';
  if (movieOpen) return 'Close the residue tour movie controls.';
  if (!canRealignToResidues) return 'Disabled until residues are selected in both viewers.';
  return 'Open the residue tour movie controls to preview or export a movie visiting the selected residues.';
};

/**
 * GeneralControls component that provides synchronization and realignment controls.
 * @param {GeneralControlsProps} props - The props for the GeneralControls component.
 * @returns {JSX.Element} The GeneralControls component.
 */
const GeneralControls: React.FC<GeneralControlsProps> = ({
  viewerA,
  viewerB,
  activeViewer,
  syncEnabled,
  syncSuspend = false,
  setSyncEnabled,
  syncDisabled,
  sessionMenu,
  selectedChainIdAlignedTo,
  selectedChainIdAligned,
  chainRealignSummary,
  realignmentExists,
  handleRealignToChains,
  canRealignToResidues,
  residueRealignmentExists,
  residueRealignSummary,
  handleRealignToResidues,
  selectedSubunitAlignedTo,
  selectedSubunitAligned,
  subunitRealignmentExists,
  canRealignToSubunits,
  handleRealignToSubunits,
  movieOpen = false,
  movieRunning = false,
  onToggleMovie,
  idPrefix = 'generalcontrols',
}) => (
  <div className="General-Controls" id={idPrefix ? `${idPrefix}-${idSuffix}` : idSuffix}>
    {sessionMenu}
    <SyncButton
      viewerA={viewerA}
      viewerB={viewerB}
      activeViewer={activeViewer}
      disabled={syncDisabled}
      syncEnabled={syncEnabled}
      suspendSync={syncSuspend}
      setSyncEnabled={setSyncEnabled}
      id={idPrefix ? `${idPrefix}-${syncSelectIdSuffix}` : syncSelectIdSuffix}
      title={getSyncTitle(syncDisabled)}
    />
    <button
      className="btn btn-primary"
      disabled={!canRealignToSubunits || subunitRealignmentExists}
      onClick={handleRealignToSubunits}
      id={`${idPrefix}-realign-subunit-btn`}
      title={getSubunitAlignTitle(canRealignToSubunits, subunitRealignmentExists)}
    >
      {canRealignToSubunits
        ? subunitRealignmentExists
          ? `Already aligned subunits: ${selectedSubunitAlignedTo} -> ${selectedSubunitAligned}`
          : `Align Subunits: ${selectedSubunitAlignedTo} -> ${selectedSubunitAligned}`
        : 'Align Subunits'}
    </button>
    <button
      className="btn btn-primary"
      disabled={!selectedChainIdAlignedTo || !selectedChainIdAligned || realignmentExists}
      onClick={handleRealignToChains}
      id={`${idPrefix}-realign-btn`}
      title={getChainAlignTitle(selectedChainIdAlignedTo, selectedChainIdAligned, realignmentExists)}
    >
      {selectedChainIdAlignedTo && selectedChainIdAligned
        ? realignmentExists
          ? `Already aligned chains: ${chainRealignSummary ?? `${selectedChainIdAlignedTo} → ${selectedChainIdAligned}`}`
          : `Align Chains: ${chainRealignSummary ?? `${selectedChainIdAlignedTo} → ${selectedChainIdAligned}`}`
        : 'Align Chains'}
    </button>
    <button
      className="btn btn-primary"
      disabled={!canRealignToResidues || residueRealignmentExists}
      onClick={handleRealignToResidues}
      id={`${idPrefix}-realign-residue-btn`}
      title={getResidueAlignTitle(canRealignToResidues, residueRealignmentExists)}
    >
      {canRealignToResidues
        ? residueRealignmentExists
          ? `Already aligned residues: ${residueRealignSummary}`
          : `Align Residues: ${residueRealignSummary}`
        : 'Align Residues'}
    </button>
    {onToggleMovie && <button
      className="btn btn-primary"
      disabled={movieRunning || (!movieOpen && !canRealignToResidues)}
      onClick={onToggleMovie}
      id={`${idPrefix}-movie-btn`}
      aria-expanded={movieOpen}
      title={getMovieTitle(canRealignToResidues, movieOpen, movieRunning)}
    >
      Movie
    </button>}
  </div>
);

export default GeneralControls;
