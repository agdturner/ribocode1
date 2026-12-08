import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Quat, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { SyncRuntimeContext } from 'molstar/lib/mol-task/execution/synchronous';
import type { H264MP4Encoder } from 'h264-mp4-encoder';
import encoderUrl from 'h264-mp4-encoder/embuild/dist/h264-mp4-encoder.web.js?url';

export type OrbitAxis = 'horizontal' | 'vertical';

export function orbitSnapshot(snapshot: Camera.Snapshot, axis: OrbitAxis, phase: number): Camera.Snapshot {
    const direction = Vec3.sub(Vec3(), snapshot.position, snapshot.target);
    const up = Vec3.normalize(Vec3(), snapshot.up);
    const rotationAxis = axis === 'horizontal'
        ? up
        : Vec3.normalize(Vec3(), Vec3.cross(Vec3(), up, direction));
    const rotation = Quat.setAxisAngle(Quat(), rotationAxis, 2 * Math.PI * phase);
    const position = Vec3.add(Vec3(), snapshot.target, Vec3.transformQuat(Vec3(), direction, rotation));
    return { ...snapshot, position, up: Vec3.transformQuat(Vec3(), up, rotation) };
}

type EncoderFactory = { createH264MP4Encoder: () => Promise<H264MP4Encoder> };

declare global {
    interface Window { HME?: EncoderFactory }
}

let encoderLoading: Promise<EncoderFactory> | undefined;

function loadEncoder(): Promise<EncoderFactory> {
    if (window.HME) return Promise.resolve(window.HME);
    if (!encoderLoading) {
        encoderLoading = new Promise<EncoderFactory>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = encoderUrl;
            script.onload = () => {
                if (typeof window.HME?.createH264MP4Encoder === 'function') resolve(window.HME);
                else reject(new Error('The movie encoder did not initialize.'));
            };
            script.onerror = () => reject(new Error('Unable to load the movie encoder.'));
            document.head.appendChild(script);
        }).catch(error => {
            encoderLoading = undefined;
            throw error;
        });
    }
    return encoderLoading;
}

export function nextFrame(): Promise<number> {
    return new Promise(resolve => requestAnimationFrame(resolve));
}

export function applyOrbit(viewers: [PluginUIContext, PluginUIContext], snapshots: [Camera.Snapshot, Camera.Snapshot], axis: OrbitAxis, phase: number) {
    viewers.forEach((viewer, i) => {
        const canvas = viewer.canvas3d;
        if (!canvas) throw new Error('A viewer is no longer available.');
        canvas.camera.setState(orbitSnapshot(snapshots[i], axis, phase), 0);
        canvas.requestDraw();
    });
}

export function movieHeader(datasetName: string | undefined, role: string, detail: string): string {
    const name = datasetName?.trim() || role;
    return detail ? `${name}: ${detail}` : name;
}

export async function renderComparisonMovie(
    viewers: [PluginUIContext, PluginUIContext],
    snapshots: [Camera.Snapshot, Camera.Snapshot],
    axis: OrbitAxis,
    seconds: number,
    signal: AbortSignal,
    onProgress: (completed: number, total: number) => void,
    chains: [string, string],
    datasetNames: [string, string],
    applyFrame?: (phase: number) => [string, string],
): Promise<Blob> {
    const fps = 12;
    const size = 360;
    const header = 32;
    const frameCount = seconds * fps;
    const passes = viewers.map(viewer => {
        const pass = viewer.helpers.viewportScreenshot?.imagePass;
        if (!pass) throw new Error('A viewer does not support image export.');
        return pass;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size * 2;
    canvas.height = size + header;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the movie composition canvas.');
    const factory = await loadEncoder();
    if (signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
    const encoder = await factory.createH264MP4Encoder();
    const passProps = passes.map(pass => ({ multiSample: pass.props.multiSample, illumination: pass.props.illumination }));
    const runningLoops = viewers.map(viewer => viewer.animationLoop.isAnimating);
    try {
        viewers.forEach(viewer => viewer.animationLoop.stop());
        passes.forEach(pass => pass.setProps({
            multiSample: { ...pass.props.multiSample, mode: 'off' },
            illumination: { ...pass.props.illumination, enabled: false },
        }));
        encoder.width = canvas.width;
        encoder.height = canvas.height;
        encoder.frameRate = fps;
        encoder.quantizationParameter = 20;
        encoder.initialize();
        await Promise.all(passes.map(pass => pass.updateBackground()));
        for (let frame = 0; frame < frameCount; frame++) {
            if (signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
            const labels = applyFrame ? applyFrame(frame / frameCount) : chains;
            if (!applyFrame) applyOrbit(viewers, snapshots, axis, frame / frameCount);
            const left = await passes[0].getImageData(SyncRuntimeContext, size, size);
            const right = await passes[1].getImageData(SyncRuntimeContext, size, size);
            context.fillStyle = '#202020';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.putImageData(left, 0, header);
            context.putImageData(right, size, header);
            context.fillStyle = '#fff';
            context.font = '16px sans-serif';
            context.fillText(movieHeader(datasetNames[0], 'AlignedTo', labels[0]), 10, 22, size - 20);
            context.fillText(movieHeader(datasetNames[1], 'Aligned', labels[1]), size + 10, 22, size - 20);
            encoder.addFrameRgba(context.getImageData(0, 0, canvas.width, canvas.height).data);
            onProgress(frame + 1, frameCount);
            await nextFrame();
        }
        if (signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
        encoder.finalize();
        const bytes = new Uint8Array(encoder.FS.readFile(encoder.outputFilename));
        return new Blob([bytes], { type: 'video/mp4' });
    } finally {
        passes.forEach((pass, i) => pass.setProps(passProps[i]));
        viewers.forEach((viewer, i) => {
            if (runningLoops[i]) viewer.animationLoop.start();
        });
        encoder.delete();
    }
}
