/**
 * Utilities for tracking chain-pair realign operations.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-12-01
 * @see https://github.com/ribocode-slola/ribocode1
 */

export const makeRealignPairKey = (from: string, to: string): string => `${from}::${to}`;

export const hasRealignPair = (pairs: string[], from: string, to: string): boolean => {
  const key = makeRealignPairKey(from, to);
  return pairs.includes(key);
};

export const addRealignPair = (pairs: string[], from: string, to: string): string[] => {
  const key = makeRealignPairKey(from, to);
  return pairs.includes(key) ? pairs : [...pairs, key];
};
