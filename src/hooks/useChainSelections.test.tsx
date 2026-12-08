/**
 * Tests for ordered per-dataset chain and residue selection state.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT.
 * @author Copilot, Andy Turner
 * @version 1.1.2
 * @lastModified 2026-12-08
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useChainSelections } from './useChainSelections';

describe('useChainSelections', () => {
  it('keeps highlighting independent across slots and datasets and follows reordered selections', () => {
    const { result } = renderHook(() => [useChainSelections(), useChainSelections()] as const);
    act(() => {
      ['A', 'A', 'C'].forEach((chain, index) => result.current[0].setChain(index, chain));
      result.current[0].setAdditionalChains(['D', 'E']);
      result.current[1].setChain(0, 'A');
      [0, 1, 3, 4].forEach(index => result.current[0].setHighlight(index, true));
      result.current[0].setHighlight(1, false);
      result.current[0].setHighlight(3, false);
      result.current[0].move(0, 1);
      result.current[0].move(4, -1);
    });
    expect(result.current[0].slots.map(slot => Boolean(slot.highlightOn))).toEqual([false, true, false, true, false]);
    expect(result.current[1].slots[0].highlightOn).toBeUndefined();
    act(() => {
      result.current[0].setResidues(1, ['194:A']);
      result.current[0].setInspection([1], true);
    });
    expect(result.current[0].slots[1].highlightOn).toBe(true);
    act(() => {
      result.current[0].setChain(1, 'X');
      result.current[0].setAdditionalChains([]);
      result.current[0].setAdditionalChains(['E']);
    });
    expect(result.current[0].slots.some(slot => slot.highlightOn)).toBe(false);
  });

  it('restores exact highlighted slots without sharing state between repeated chain selections', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => {
      result.current.setChain(0, 'A');
      result.current.setChain(1, 'A');
      result.current.setAdditionalChains(['D']);
      result.current.setHighlight(0, true);
      result.current.restoreHighlights([{ index: 1, chainId: 'A' }, { index: 3, chainId: 'D' }]);
    });
    expect(result.current.slots.map(slot => Boolean(slot.highlightOn))).toEqual([false, true, false, true]);
    act(() => result.current.restoreHighlights([]));
    expect(result.current.slots.some(slot => slot.highlightOn)).toBe(false);
  });

  it('keeps inspection independent for every slot, including repeated chains and datasets', () => {
    const { result } = renderHook(() => [useChainSelections(), useChainSelections()] as const);
    act(() => {
      result.current[0].setChain(0, 'A');
      result.current[0].setChain(1, 'A');
      result.current[0].setAdditionalChains(['D', 'E']);
      result.current[1].setChain(0, 'A');
      result.current[0].setInspection([0, 1, 3, 4], true);
      result.current[0].setInspection([1, 3], false);
    });
    expect(result.current[0].slots.map(slot => Boolean(slot.inspectOn))).toEqual([true, false, false, false, true]);
    expect(result.current[1].slots.some(slot => slot.inspectOn)).toBe(false);
  });

  it('keeps inspection with a moved selection and clears it on replacement or removal', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => {
      ['A', 'B', 'C'].forEach((chain, index) => result.current.setChain(index, chain));
      result.current.setAdditionalChains(['D']);
      result.current.setInspection([0, 3], true);
      result.current.setResidues(0, ['194:A']);
      result.current.move(0, 1);
      result.current.move(3, -1);
    });
    expect(result.current.slots.filter(slot => slot.inspectOn).map(slot => slot.chainId)).toEqual(['A', 'D']);
    act(() => {
      result.current.setChain(1, 'X');
      result.current.setChain(2, '');
    });
    expect(result.current.slots.some(slot => slot.inspectOn)).toBe(false);
    act(() => {
      result.current.setInspection([3], true);
      result.current.setAdditionalChains([]);
      result.current.setAdditionalChains(['C']);
    });
    expect(result.current.slots[3].inspectOn).toBeUndefined();
  });

  it('restores inspection only for matching slot and chain identities, replacing previous state', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => {
      result.current.setChain(0, 'A');
      result.current.setChain(1, 'A');
      result.current.setAdditionalChains(['D']);
      result.current.setInspection([0], true);
      result.current.restoreInspection([{ index: 1, chainId: 'A' }, { index: 3, chainId: 'D' }, { index: 2, chainId: 'X' }]);
    });
    expect(result.current.slots.map(slot => Boolean(slot.inspectOn))).toEqual([false, true, false, true]);
    act(() => result.current.restoreInspection([]));
    expect(result.current.slots.some(slot => slot.inspectOn)).toBe(false);
  });

  it('keeps each chain and its residue IDs in one ordered selection', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => {
      result.current.setChain(0, 'A');
      result.current.setResidues(0, ['194:A', '194:B']);
      result.current.setChain(1, 'B');
      result.current.setResidues(1, []);
      result.current.setChain(2, 'C');
      result.current.setResidues(2, ['3']);
      result.current.setAdditionalChains(['D', 'E']);
      result.current.setResidues(3, ['7']);
      result.current.setResidues(4, []);
    });
    expect(result.current.slots).toEqual([
      { chainId: 'A', residueIds: ['194:A', '194:B'] },
      { chainId: 'B', residueIds: [] },
      { chainId: 'C', residueIds: ['3'] },
      { chainId: 'D', residueIds: ['7'] },
      { chainId: 'E', residueIds: [] },
    ]);
  });

  it('retains existing extra selections on append and discards removed selections', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => {
      result.current.setAdditionalChains(['D']);
      result.current.setResidues(3, ['4']);
      result.current.setAdditionalChains(['D', 'E']);
      result.current.setResidues(4, []);
    });
    expect(result.current.slots.slice(3)).toEqual([
      { chainId: 'D', residueIds: ['4'] },
      { chainId: 'E', residueIds: [] },
    ]);
    act(() => result.current.setAdditionalChains([]));
    act(() => result.current.setAdditionalChains(['D']));
    expect(result.current.slots[3]).toEqual({ chainId: 'D', residueIds: null });
  });

  it('keeps datasets independent and distinguishes an empty selection from the default', () => {
    const { result } = renderHook(() => [useChainSelections(), useChainSelections()] as const);
    act(() => {
      result.current[0].setAdditionalChains(['A']);
      result.current[1].setAdditionalChains(['A']);
      result.current[0].setResidues(3, []);
    });

    expect(result.current[0].slots[3].residueIds).toEqual([]);
    expect(result.current[1].slots[3].residueIds).toBeNull();
  });

  it('initializes a replacement chain without carrying the old residue selection', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => {
      result.current.setChain(0, 'A');
      result.current.setResidues(0, ['194:A']);
      result.current.setChain(0, 'B');
    });
    expect(result.current.slots[0]).toEqual({ chainId: 'B', residueIds: null });
  });

  it('moves complete selections across fixed and additional slots without affecting another dataset', () => {
    const { result } = renderHook(() => [useChainSelections(), useChainSelections()] as const);
    act(() => {
      for (const [index, chain] of ['A', 'B', 'C'].entries()) result.current[0].setChain(index, chain);
      result.current[0].setAdditionalChains(['D', 'E']);
      result.current[0].setResidues(0, ['194:A']);
      result.current[0].setResidues(1, []);
      result.current[0].setResidues(2, ['3']);
      result.current[0].setResidues(3, ['194:B']);
      result.current[0].setResidues(4, []);
      result.current[1].setChain(0, 'X');
    });
    act(() => {
      result.current[0].move(0, 1);
      result.current[0].move(3, -1);
      result.current[0].move(4, -1);
    });
    expect(result.current[0].slots).toEqual([
      { chainId: 'B', residueIds: [] },
      { chainId: 'A', residueIds: ['194:A'] },
      { chainId: 'D', residueIds: ['194:B'] },
      { chainId: 'E', residueIds: [] },
      { chainId: 'C', residueIds: ['3'] },
    ]);
    expect(result.current[1].slots[0].chainId).toBe('X');
  });

  it('does not move into an empty or out-of-range slot', () => {
    const { result } = renderHook(() => useChainSelections());
    act(() => result.current.setChain(0, 'A'));
    const before = result.current.slots;
    act(() => {
      result.current.move(0, -1);
      result.current.move(0, 1);
      result.current.move(4, -1);
    });
    expect(result.current.slots).toBe(before);
  });
});
