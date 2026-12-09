import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { vi } from 'vitest';
import { movieHeader, orbitSnapshot, renderComparisonMovie } from './comparisonMovie';
import { MOVIE_FRAME_RATES, MOVIE_RESOLUTIONS, type MovieResolution } from './comparisonMovieSettings';

describe('comparison movie orbit', () => {
    const snapshot = {
        ...Camera.createDefaultSnapshot(),
        target: Vec3.create(1, 2, 3),
        position: Vec3.create(1, 2, 13),
        up: Vec3.create(0, 1, 0),
    };

    it('orbits around the target in two perpendicular directions without mutating the starting view', () => {
        const horizontal = orbitSnapshot(snapshot, 'horizontal', 0.25);
        const vertical = orbitSnapshot(snapshot, 'vertical', 0.25);
        for (const [actual, expected] of [[horizontal.position, [11, 2, 3]], [vertical.position, [1, -8, 3]]] as const) {
            expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value));
        }
        expect(Array.from(snapshot.position)).toEqual([1, 2, 13]);
        expect(Array.from(horizontal.target)).toEqual([1, 2, 3]);
        expect(Vec3.distance(vertical.position, vertical.target)).toBeCloseTo(10);
    });

    describe('comparison movie export', () => {
        const cases = (Object.keys(MOVIE_RESOLUTIONS) as MovieResolution[]).flatMap(resolution =>
            MOVIE_FRAME_RATES.flatMap(fps => [false, true].map(cancelled => ({ resolution, fps, cancelled }))));
        it.each(cases)('renders $resolution at $fps fps and cleans up (cancelled: $cancelled)', async ({ resolution, fps, cancelled }) => {
            const abort = new AbortController();
            const encoder = {
                initialize: vi.fn(), finalize: vi.fn(), delete: vi.fn(), addFrameRgba: vi.fn(),
                FS: { readFile: vi.fn(() => new Uint8Array([0, 1, 2])) }, outputFilename: 'movie.mp4',
            };
            const pass = {
                props: { multiSample: { mode: 'on' }, illumination: { enabled: true } },
                setProps: vi.fn(), updateBackground: vi.fn().mockResolvedValue(undefined),
                getImageData: vi.fn().mockResolvedValue({}),
            };
            const loop = { isAnimating: true, stop: vi.fn(), start: vi.fn() };
            const viewers = [0, 1].map(() => ({ helpers: { viewportScreenshot: { imagePass: pass } }, animationLoop: loop })) as unknown as [PluginUIContext, PluginUIContext];
            const context = {
                fillRect: vi.fn(), putImageData: vi.fn(), fillText: vi.fn(),
                getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
            };
            const apply = vi.fn((): [string, string] => ['CU', 'CP']);
            const progress = vi.fn(() => { if (cancelled) abort.abort(); });
            vi.stubGlobal('HME', { createH264MP4Encoder: () => Promise.resolve(encoder) });
            vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
            vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
                queueMicrotask(() => callback(0));
                return 1;
            });
            try {
                const result = renderComparisonMovie(viewers, 1, abort.signal, progress, ['', ''], apply, { resolution, fps });
                if (cancelled) await expect(result).rejects.toMatchObject({ name: 'AbortError' });
                else await expect(result).resolves.toMatchObject({ type: 'video/mp4', size: 3 });
                const { width, height, scale } = MOVIE_RESOLUTIONS[resolution];
                expect(encoder).toMatchObject({ width, height, frameRate: fps, quantizationParameter: 20 });
                expect(pass.getImageData).toHaveBeenCalledWith(expect.anything(), width / 2, width / 2);
                expect(context.putImageData).toHaveBeenCalledWith(expect.anything(), width / 2, 32 * scale);
                expect(context).toMatchObject({ font: `${16 * scale}px sans-serif` });
                expect(context.fillText).toHaveBeenCalledWith('Aligned: CP', width / 2 + 10 * scale, 22 * scale, width / 2 - 20 * scale);
                expect(encoder.addFrameRgba).toHaveBeenCalledTimes(cancelled ? 1 : fps);
                expect(progress).toHaveBeenLastCalledWith(cancelled ? 1 : fps, fps);
                expect(apply).toHaveBeenLastCalledWith(cancelled ? 0 : (fps - 1) / fps);
                expect(encoder.finalize).toHaveBeenCalledTimes(1);
                expect(encoder.delete).toHaveBeenCalledTimes(1);
                expect(encoder.finalize.mock.invocationCallOrder[0]).toBeLessThan(encoder.delete.mock.invocationCallOrder[0]);
                expect(pass.setProps).toHaveBeenLastCalledWith(pass.props);
                expect(loop.start).toHaveBeenCalledTimes(2);
                expect(encoder.FS.readFile).toHaveBeenCalledTimes(cancelled ? 0 : 1);
            } finally {
                vi.restoreAllMocks();
                vi.unstubAllGlobals();
            }
        });
    });

    it('returns to the original view after one full rotation', () => {
        for (const axis of ['horizontal', 'vertical'] as const) {
            const result = orbitSnapshot(snapshot, axis, 1);
            for (let i = 0; i < 3; i++) {
                expect(result.position[i]).toBeCloseTo(snapshot.position[i]);
                expect(result.up[i]).toBeCloseTo(snapshot.up[i]);
            }
        }
    });

    it('labels movie views by dataset name, falling back to the dataset role', () => {
        expect(movieHeader('6XU6', 'AlignedTo', 'CU')).toBe('6XU6: CU');
        expect(movieHeader(' 6XU8 ', 'Aligned', 'Zooming in: CU')).toBe('6XU8: Zooming in: CU');
        expect(movieHeader('', 'Aligned', 'CU')).toBe('Aligned: CU');
        expect(movieHeader(undefined, 'AlignedTo', '')).toBe('AlignedTo');
    });
});
