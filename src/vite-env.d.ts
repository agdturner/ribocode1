/**
 * Vite environment typing declarations.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-12-01
 * @see https://github.com/ribocode-slola/ribocode1
 */
/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_SYNC_POLL_INTERVAL_MS?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
