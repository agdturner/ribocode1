/**
 * Test setup file to configure testing environment.
 * 
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 * 
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-04-24
 * @see https://github.com/ribocode-slola/ribocode1
 */
import '@testing-library/jest-dom';
import { vi } from 'vitest';

Object.defineProperty(window, 'alert', {
    configurable: true,
    writable: true,
    value: () => undefined,
});
Object.defineProperty(window, 'confirm', {
    configurable: true,
    writable: true,
    value: () => false,
});
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: vi.fn(() => null),
});
