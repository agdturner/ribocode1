/**
 * Hook for saving complete sessions with embedded files.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-12-01
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { useCallback } from 'react';
import { fileToEmbeddedSessionFile, type EmbeddedSessionFiles } from '../utils/session';
import { buildSessionExportMetadata, buildSessionFilename, saveJsonWithPickerOrDownload } from './useSessionSave';

/**
 * Hook to generate and save the current session state as a JSON file with embedded file data.
 */
export function useSessionSaveAll(
  getSessionState: () => any,
  getEmbeddedFiles: () => Record<string, File | null | undefined>
) {
  const handleSaveSessionAll = useCallback(async () => {
    try {
      const session = getSessionState();
      const embeddedFiles: EmbeddedSessionFiles = {};
      const fileEntries = Object.entries(getEmbeddedFiles());
      for (const [filename, file] of fileEntries) {
        if (!file) continue;
        embeddedFiles[filename] = await fileToEmbeddedSessionFile(file);
      }
      const payload = {
        ...session,
        schemaVersion: 2,
        sessionMetadata: buildSessionExportMetadata('save-all'),
        embeddedFiles,
      };
      const payloadJson = JSON.stringify(payload, null, 2);
      const defaultFilename = buildSessionFilename('session-all');
      await saveJsonWithPickerOrDownload(payloadJson, defaultFilename);
    } catch (err) {
      alert('Failed to save session: ' + (err instanceof Error ? err.message : err));
    }
  }, [getSessionState, getEmbeddedFiles]);

  return handleSaveSessionAll;
}
