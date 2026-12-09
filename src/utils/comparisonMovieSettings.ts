export const MOVIE_RESOLUTIONS = {
    standard: { label: 'Standard', scale: 1, width: 720, height: 392 },
    high: { label: 'High', scale: 2, width: 1440, height: 784 },
    'very-high': { label: 'Very high', scale: 3, width: 2160, height: 1176 },
} as const;

export const MOVIE_FRAME_RATES = [12, 24] as const;
export type MovieResolution = keyof typeof MOVIE_RESOLUTIONS;
export interface MovieExportSettings {
    resolution: MovieResolution;
    fps: typeof MOVIE_FRAME_RATES[number];
}
export const DEFAULT_MOVIE_EXPORT_SETTINGS: MovieExportSettings = { resolution: 'standard', fps: 12 };

export function isMovieResolution(value: unknown): value is MovieResolution {
    return typeof value === 'string' && Object.hasOwn(MOVIE_RESOLUTIONS, value);
}

export function isMovieFrameRate(value: unknown): value is MovieExportSettings['fps'] {
    return value === 12 || value === 24;
}

export function restoreMovieExportSettings(value: unknown): MovieExportSettings {
    if (value === undefined) return { ...DEFAULT_MOVIE_EXPORT_SETTINGS };
    if (!value || typeof value !== 'object') {
        console.warn('Invalid movie export settings; restoring defaults.');
        return { ...DEFAULT_MOVIE_EXPORT_SETTINGS };
    }
    const resolution = 'resolution' in value ? value.resolution : undefined;
    const fps = 'fps' in value ? value.fps : undefined;
    if (resolution !== undefined && !isMovieResolution(resolution)) console.warn('Invalid movie export resolution; restoring Standard.');
    if (fps !== undefined && !isMovieFrameRate(fps)) console.warn('Invalid movie export frame rate; restoring 12 fps.');
    return {
        resolution: isMovieResolution(resolution) ? resolution : DEFAULT_MOVIE_EXPORT_SETTINGS.resolution,
        fps: isMovieFrameRate(fps) ? fps : DEFAULT_MOVIE_EXPORT_SETTINGS.fps,
    };
}
