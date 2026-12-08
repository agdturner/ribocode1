import React, { useEffect, useRef, useState } from 'react';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { download } from 'molstar/lib/mol-util/download';
import { applyOrbit, nextFrame, renderComparisonMovie, type OrbitAxis } from '../utils/comparisonMovie';
import type { ChainSelection } from '../hooks/useChainSelections';
import ComparisonTour from './ComparisonTour';

interface Props {
    viewerA: PluginUIContext | null;
    viewerB: PluginUIContext | null;
    chainA: string;
    chainB: string;
    datasetNames: [string, string];
    referenceSelections: ChainSelection[];
    movingSelections: ChainSelection[];
    structureRefs: [[string | null, string | null], [string | null, string | null]];
    onRunningChange: (running: boolean) => void;
}

export default function ComparisonMovie({ viewerA, viewerB, chainA, chainB, datasetNames, referenceSelections, movingSelections, structureRefs, onRunningChange }: Props) {
    const [open, setOpen] = useState(false);
    const [axis, setAxis] = useState<OrbitAxis>('horizontal');
    const [seconds, setSeconds] = useState(8);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [tourRunning, setTourRunning] = useState(false);
    const controller = useRef<AbortController | null>(null);

    useEffect(() => () => controller.current?.abort(), []);

    async function run(exportMovie: boolean) {
        if (!viewerA?.canvas3d || !viewerB?.canvas3d || controller.current) return;
        if (viewerA.canvas3d.camera.transition.inTransition || viewerB.canvas3d.camera.transition.inTransition) {
            setError('Wait for the camera zoom to finish before starting.');
            return;
        }
        if (viewerA.managers.animation.isAnimating || viewerB.managers.animation.isAnimating) {
            setError('Stop other Mol* animations before starting a comparison movie.');
            return;
        }
        const viewers: [PluginUIContext, PluginUIContext] = [viewerA, viewerB];
        const snapshots: [ReturnType<typeof viewerA.canvas3d.camera.getSnapshot>, ReturnType<typeof viewerB.canvas3d.camera.getSnapshot>] = [
            viewerA.canvas3d.camera.getSnapshot(), viewerB.canvas3d.camera.getSnapshot(),
        ];
        const abort = new AbortController();
        controller.current = abort;
        setError('');
        setBusy(true);
        onRunningChange(true);
        setStatus(exportMovie ? 'Preparing movie...' : 'Playing preview...');
        try {
            // Let React suspend interactive camera synchronization before moving either camera.
            await nextFrame();
            await nextFrame();
            if (abort.signal.aborted) return;
            if (exportMovie) {
                const blob = await renderComparisonMovie(viewers, snapshots, axis, seconds, abort.signal,
                    (done, total) => setStatus(`Rendering frame ${done} of ${total}...`), [chainA, chainB], datasetNames);
                if (!abort.signal.aborted) {
                    const safeChain = (chain: string) => chain.replace(/[^A-Za-z0-9_-]/g, '_');
                    download(blob, `ribocode-${safeChain(chainA)}-${safeChain(chainB)}-orbit.mp4`);
                    setStatus('Movie rendered. Your download should start shortly.');
                }
            } else {
                const start = await nextFrame();
                let elapsed = 0;
                while (!abort.signal.aborted && elapsed < seconds * 1000) {
                    const time = await nextFrame();
                    elapsed = time - start;
                    applyOrbit(viewers, snapshots, axis, Math.min(elapsed / (seconds * 1000), 1));
                }
                setStatus(abort.signal.aborted ? 'Preview stopped.' : 'Preview complete.');
            }
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') setStatus('Movie cancelled.');
            else {
                console.error('Comparison movie failed:', err);
                setError(err instanceof Error ? err.message : 'Comparison movie failed.');
                setStatus('');
            }
        } finally {
            viewers.forEach((viewer, i) => {
                viewer.canvas3d?.camera.setState(snapshots[i], 0);
                viewer.canvas3d?.requestDraw();
            });
            controller.current = null;
            onRunningChange(false);
            setBusy(false);
        }
    }

    return <section aria-label="Comparison movie">
        <button type="button" className="btn btn-primary" onClick={() => setOpen(!open)} aria-expanded={open}>
            Comparison movie (experimental)
        </button>
        {open && <div>
            <p>Align and zoom to a chain in each viewer first. The orbit preserves the current framing; sync is paused while it runs.</p>
            <p>Selected chains: {chainA || 'none'} / {chainB || 'none'}. Export is 720 × 392 MP4 at 12 fps; square views may frame structures differently from the screen.</p>
            <label>Orbit direction{' '}
                <select value={axis} onChange={event => setAxis(event.target.value as OrbitAxis)} disabled={busy}>
                    <option value="horizontal">Horizontal</option>
                    <option value="vertical">Vertical</option>
                </select>
            </label>{' '}
            <label>Duration{' '}
                <select aria-label="Duration" value={seconds} onChange={event => setSeconds(Number(event.target.value))} disabled={busy}>
                    <option value={4}>4 seconds</option>
                    <option value={8}>8 seconds</option>
                    <option value={12}>12 seconds</option>
                </select>
            </label>{' '}
            <button type="button" className="btn btn-primary" disabled={busy || tourRunning || !viewerA || !viewerB || !chainA || !chainB} onClick={() => void run(false)}>Preview orbit</button>{' '}
            <button type="button" className="btn btn-primary" disabled={busy || tourRunning || !viewerA || !viewerB || !chainA || !chainB} onClick={() => void run(true)}>Export MP4</button>
            {status && <p role="status">{status}</p>}
            {error && <p role="alert">{error}</p>}
            <ComparisonTour viewerA={viewerA} viewerB={viewerB} refs={structureRefs} datasetNames={datasetNames}
                reference={referenceSelections} moving={movingSelections}
                disabled={busy} onRunningChange={running => { setTourRunning(running); onRunningChange(running); }} />
        </div>}
        {busy && <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.02)' }}>
            <div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', background: 'white', padding: 8 }}>
                <span role="status">{status}</span>{' '}
                <button type="button" className="btn btn-secondary" onClick={() => controller.current?.abort()}>Stop</button>
            </div>
        </div>}
    </section>;
}
