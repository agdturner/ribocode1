import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isMovieResolution, MOVIE_FRAME_RATES, MOVIE_RESOLUTIONS } from '../src/utils/comparisonMovieSettings';
import { nativeClippingLaunchOptions } from './helpers/native-clipping';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';

test.use({ launchOptions: nativeClippingLaunchOptions });

function boxes(bytes: Buffer, start = 0, end = bytes.length): Array<{ type: string; start: number; end: number }> {
    const result = [];
    for (let offset = start; offset + 8 <= end;) {
        const size = bytes.readUInt32BE(offset);
        if (size < 8 || offset + size > end) throw new Error('Invalid MP4 box size.');
        result.push({ type: bytes.toString('ascii', offset + 4, offset + 8), start: offset + 8, end: offset + size });
        offset += size;
    }
    return result;
}

function videoTiming(bytes: Buffer) {
    const child = (start: number, end: number, type: string) => {
        const box = boxes(bytes, start, end).find(box => box.type === type);
        if (!box) throw new Error(`Missing MP4 ${type} box.`);
        return box;
    };
    const moov = child(0, bytes.length, 'moov');
    const trak = child(moov.start, moov.end, 'trak');
    const mdia = child(trak.start, trak.end, 'mdia');
    const mdhd = child(mdia.start, mdia.end, 'mdhd');
    expect(bytes[mdhd.start]).toBe(0);
    const timescale = bytes.readUInt32BE(mdhd.start + 12);
    const duration = bytes.readUInt32BE(mdhd.start + 16) / timescale;
    const minf = child(mdia.start, mdia.end, 'minf');
    const stbl = child(minf.start, minf.end, 'stbl');
    const stts = child(stbl.start, stbl.end, 'stts');
    const entries = bytes.readUInt32BE(stts.start + 4);
    let frames = 0;
    const rates = [];
    for (let i = 0; i < entries; i++) {
        frames += bytes.readUInt32BE(stts.start + 8 + i * 8);
        rates.push(timescale / bytes.readUInt32BE(stts.start + 12 + i * 8));
    }
    return { frames, rates, duration };
}

test('native Mol* exports every resolution and frame rate with correct MP4 timing', async ({ page }) => {
    test.setTimeout(240000);
    const cif = await fs.readFile(path.resolve('e2e/fixtures/inspection-colors.cif'), 'utf8');
    await page.route('**/movie-export-test', route => route.fulfill({
        contentType: 'text/html',
        body: '<html><body><div id="left" style="position:absolute;width:360px;height:360px"></div><div id="right" style="position:absolute;left:360px;width:360px;height:360px"></div></body></html>',
    }));
    await page.goto('/movie-export-test');
    const results = await page.evaluate(async ({ cif, resolutions, rates }) => {
        const load = (url: string) => import(/* @vite-ignore */ url);
        const refresh = (await load('/@react-refresh')).default;
        refresh.injectIntoGlobalHook(window);
        Object.assign(window, { $RefreshReg$: () => {}, $RefreshSig$: () => (type: unknown) => type, __vite_plugin_react_preamble_installed__: true });
        await load('/node_modules/molstar/lib/mol-plugin-ui/skin/light.scss?import');
        const { createPluginUI } = await load('/node_modules/molstar/lib/mol-plugin-ui/index.js') as typeof import('molstar/lib/mol-plugin-ui');
        const { renderReact18 } = await load('/node_modules/molstar/lib/mol-plugin-ui/react18.js') as typeof import('molstar/lib/mol-plugin-ui/react18');
        const { Color } = await load('/node_modules/molstar/lib/mol-util/color/index.js') as typeof import('molstar/lib/mol-util/color');
        const { renderComparisonMovie, orbitSnapshot } = await load('/src/utils/comparisonMovie.ts') as typeof import('../src/utils/comparisonMovie');
        const { isMovieResolution } = await load('/src/utils/comparisonMovieSettings.ts') as typeof import('../src/utils/comparisonMovieSettings');
        const viewers: PluginUIContext[] = [];
        const results = [];
        try {
            for (const id of ['left', 'right']) {
                const target = document.getElementById(id);
                if (!target) throw new Error('Missing test viewer container.');
                const viewer = await createPluginUI({ target, render: renderReact18 });
                viewers.push(viewer);
                viewer.canvas3d?.setProps({ renderer: { backgroundColor: Color(0xffffff) } });
                const data = await viewer.builders.data.rawData({ data: cif });
                const trajectory = await viewer.builders.structure.parseTrajectory(data, 'mmcif');
                await viewer.builders.structure.hierarchy.applyPreset(trajectory, 'default', { representationPreset: 'atomic-detail' });
                viewer.canvas3d?.commit(true);
                viewer.managers.camera.reset(undefined, 0);
                await viewer.animationLoop.tick(performance.now(), { isSynchronous: true });
            }
            const canvases = viewers.map(viewer => {
                if (!viewer.canvas3d) throw new Error('Mol* canvas did not initialize.');
                return viewer.canvas3d;
            });
            const snapshots = canvases.map(canvas => canvas.camera.getSnapshot());
            if (snapshots.some(snapshot => snapshot.radius <= 0)) throw new Error(`Invalid test camera: ${JSON.stringify(snapshots)}`);
            const pair: [PluginUIContext, PluginUIContext] = [viewers[0], viewers[1]];
            for (const resolution of Object.keys(resolutions)) for (const fps of rates) {
                if (!isMovieResolution(resolution)) throw new Error('Unexpected movie resolution.');
                const start = performance.now();
                const blob = await renderComparisonMovie(pair, 0.5, new AbortController().signal, () => {},
                    ['Left', 'Right'], (phase: number) => {
                        canvases.forEach((canvas, i) => canvas.camera.setState(orbitSnapshot(snapshots[i], 'horizontal', phase), 0));
                        return ['Orbit: A', 'Orbit: A'];
                    }, { resolution, fps });
                results.push({ resolution, fps, elapsed: performance.now() - start,
                    bytes: Array.from(new Uint8Array(await blob.arrayBuffer())) });
                canvases.forEach((canvas, i) => canvas.camera.setState(snapshots[i], 0));
                if (!viewers.every(viewer => viewer.animationLoop.isAnimating)) throw new Error('Animation loops were not restored.');
            }
            const passSettings = () => viewers.map(viewer => {
                const props = viewer.helpers.viewportScreenshot?.imagePass.props;
                return JSON.stringify({ multiSample: props?.multiSample, illumination: props?.illumination });
            });
            const before = passSettings();
            const abort = new AbortController();
            let cancelled = false;
            try {
                await renderComparisonMovie(pair, 0.5, abort.signal, (completed: number) => {
                    if (completed === 2) abort.abort();
                }, ['Left', 'Right'], () => ['A', 'A'], { resolution: 'very-high', fps: 24 });
            } catch (error) {
                if (!(error instanceof DOMException) || error.name !== 'AbortError') throw error;
                cancelled = true;
            }
            if (!cancelled || JSON.stringify(passSettings()) !== JSON.stringify(before) || !viewers.every(viewer => viewer.animationLoop.isAnimating)) {
                throw new Error('Cancelled export did not restore image passes and animation loops.');
            }
        } finally {
            viewers.forEach(viewer => viewer.dispose());
        }
        return results;
    }, { cif, resolutions: MOVIE_RESOLUTIONS, rates: [...MOVIE_FRAME_RATES] });
    if (process.env.PW_MOVIE_EXPORT_OUTPUT_DIR) {
        await fs.mkdir(process.env.PW_MOVIE_EXPORT_OUTPUT_DIR, { recursive: true });
        for (const result of results) await fs.writeFile(path.join(process.env.PW_MOVIE_EXPORT_OUTPUT_DIR, `${result.resolution}-${result.fps}.mp4`), Buffer.from(result.bytes));
    }
    // Decode outside the WebGL page, as in the full residue-tour regression.
    const decoder = await page.context().newPage();
    try {
        for (const result of results) {
            if (!isMovieResolution(result.resolution)) throw new Error('Unexpected movie resolution.');
            const preset = MOVIE_RESOLUTIONS[result.resolution];
            const decoded = await decoder.evaluate(async base64 => {
                const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
                const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
                try {
                    const video = document.createElement('video');
                    video.src = url;
                    await new Promise<void>((resolve, reject) => {
                        const timer = setTimeout(() => reject(new Error('Movie decoding timed out.')), 15000);
                        video.onloadeddata = () => { clearTimeout(timer); resolve(); };
                        video.onerror = () => { clearTimeout(timer); reject(new Error('Movie cannot be decoded.')); };
                    });
                    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration };
                } finally {
                    URL.revokeObjectURL(url);
                }
            }, Buffer.from(result.bytes).toString('base64'));
            expect([decoded.width, decoded.height]).toEqual([preset.width, preset.height]);
            expect(decoded.duration).toBeCloseTo(0.5, 2);
            const timing = videoTiming(Buffer.from(result.bytes));
            expect(timing.frames).toBe(result.fps / 2);
            expect(timing.duration).toBeCloseTo(0.5, 2);
            timing.rates.forEach(rate => expect(rate).toBeCloseTo(result.fps, 4));
            console.log(`${result.resolution} / ${result.fps} fps: ${result.bytes.length} bytes in ${(result.elapsed / 1000).toFixed(1)}s`);
        }
    } finally {
        await decoder.close();
    }
});
