/**
 * Ordered chain and residue selection state for one dataset.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT.
 * @author Copilot, Andy Turner
 * @version 1.1.2
 * @lastModified 2026-12-08
 */
import { useCallback, useMemo, useState } from 'react';

export interface ChainSelection {
  chainId: string;
  residueIds: string[] | null;
  inspectOn?: boolean;
  highlightOn?: boolean;
}

const emptySlot = (): ChainSelection => ({ chainId: '', residueIds: [] });
const equalIds = (a: string[] | null, b: string[] | null) =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((id, i) => id === b[i]));

export function useChainSelections() {
  const [slots, setSlots] = useState<ChainSelection[]>(() => [emptySlot(), emptySlot(), emptySlot()]);

  const setChain = useCallback((index: number, chainId: string) => {
    setSlots(current => {
      if (current[index].chainId === chainId) return current;
      const next = current.slice();
      next[index] = { chainId, residueIds: null };
      return next;
    });
  }, []);

  const setResidues = useCallback((index: number, residueIds: string[] | null) => {
    setSlots(current => {
      if (equalIds(current[index].residueIds, residueIds)) return current;
      const next = current.slice();
      next[index] = { ...current[index], residueIds };
      return next;
    });
  }, []);

  const setInspection = useCallback((indices: number[], on: boolean) => {
    setSlots(current => current.map((slot, index) =>
      indices.includes(index) && Boolean(slot.inspectOn) !== on
        ? { ...slot, inspectOn: on }
        : slot));
  }, []);

  const restoreInspection = useCallback((entries: { index: number; chainId: string }[]) => {
    setSlots(current => current.map((slot, index) => ({
      ...slot,
      inspectOn: Boolean(slot.chainId) && entries.some(entry => entry.index === index && entry.chainId === slot.chainId),
    })));
  }, []);

  const setHighlight = useCallback((index: number, on: boolean) => {
    setSlots(current => current.map((slot, i) =>
      i === index ? { ...slot, highlightOn: on } : slot));
  }, []);

  const restoreHighlights = useCallback((entries: { index: number; chainId: string }[]) => {
    setSlots(current => current.map((slot, index) => ({
      ...slot,
      highlightOn: Boolean(slot.chainId) && entries.some(entry => entry.index === index && entry.chainId === slot.chainId),
    })));
  }, []);

  const move = useCallback((index: number, direction: -1 | 1) => {
    setSlots(current => {
      const target = index + direction;
      if (!Number.isInteger(index) || !current[index]?.chainId || !current[target]?.chainId) return current;
      const next = current.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }, []);

  const setAdditionalChains = useCallback((chainIds: string[]) => {
    setSlots(current => {
      const previous = current.slice(3);
      if (previous.length === chainIds.length && previous.every((slot, i) => slot.chainId === chainIds[i])) return current;
      return [
        ...current.slice(0, 3),
        ...chainIds.map(chainId => previous.find(slot => slot.chainId === chainId) ?? { chainId, residueIds: null }),
      ];
    });
  }, []);

  const setAdditionalResidues = useCallback((update: React.SetStateAction<Map<string, string[]>>) => {
    setSlots(current => {
      const previous = new Map(current.slice(3).flatMap(slot =>
        slot.residueIds === null ? [] : [[slot.chainId, slot.residueIds] as const]));
      const nextMap = typeof update === 'function' ? update(previous) : update;
      let changed = false;
      const next = current.map((slot, i) => {
        if (i < 3) return slot;
        const residueIds = nextMap.get(slot.chainId) ?? null;
        if (equalIds(slot.residueIds, residueIds)) return slot;
        changed = true;
        return { ...slot, residueIds };
      });
      return changed ? next : current;
    });
  }, []);

  const fixedSetters = useMemo(() => [0, 1, 2].map(index => ({
    setChain: (chainId: string) => setChain(index, chainId),
    setResidues: (ids: string[]) => setResidues(index, ids),
    resetResidues: () => setResidues(index, null),
    setResidue: (id: string) => setResidues(index, id ? [id] : []),
  })), [setChain, setResidues]);
  // Keep the chain list stable when only residue selections change.
  const extraChainKey = JSON.stringify(slots.slice(3).map(slot => slot.chainId));
  const additionalChains = useMemo(() => JSON.parse(extraChainKey) as string[], [extraChainKey]);
  const additionalResidues = useMemo(() => new Map(slots.slice(3).flatMap(slot =>
    slot.residueIds === null ? [] : [[slot.chainId, slot.residueIds] as const])), [slots]);

  return { slots, setChain, setResidues, setInspection, restoreInspection, setHighlight, restoreHighlights, move, fixedSetters, setAdditionalChains, additionalChains, additionalResidues, setAdditionalResidues };
}
