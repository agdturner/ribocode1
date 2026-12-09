import { vi } from 'vitest';
import { DEFAULT_MOVIE_EXPORT_SETTINGS, restoreMovieExportSettings } from './comparisonMovieSettings';

describe('movie export settings', () => {
    it.each([undefined, {}])('defaults absent settings in older sessions (%s)', value => {
        expect(restoreMovieExportSettings(value)).toEqual(DEFAULT_MOVIE_EXPORT_SETTINGS);
    });

    it('restores supported settings and defaults missing fields', () => {
        expect(restoreMovieExportSettings({ resolution: 'very-high', fps: 24 })).toEqual({ resolution: 'very-high', fps: 24 });
        expect(restoreMovieExportSettings({ resolution: 'high' })).toEqual({ resolution: 'high', fps: 12 });
    });

    it('reports invalid settings and restores valid fields independently', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            expect(restoreMovieExportSettings({ resolution: '__proto__', fps: 24 })).toEqual({ resolution: 'standard', fps: 24 });
            expect(restoreMovieExportSettings({ resolution: 'high', fps: 60 })).toEqual({ resolution: 'high', fps: 12 });
            expect(restoreMovieExportSettings(null)).toEqual(DEFAULT_MOVIE_EXPORT_SETTINGS);
            expect(warn).toHaveBeenCalledTimes(3);
        } finally {
            warn.mockRestore();
        }
    });
});
