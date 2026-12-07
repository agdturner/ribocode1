import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import ComparisonMovie from './ComparisonMovie';
import { renderComparisonMovie } from '../utils/comparisonMovie';

vi.mock('../utils/comparisonMovie', () => ({
    nextFrame: () => Promise.resolve(0),
    applyOrbit: vi.fn(),
    renderComparisonMovie: vi.fn(),
}));
vi.mock('molstar/lib/mol-util/download', () => ({ download: vi.fn() }));
vi.mock('./ComparisonTour', () => ({ default: () => null }));

const tourProps = {
    datasetNames: ['6XU6', '6XU8'] as [string, string],
    referenceSelections: [],
    movingSelections: [],
    structureRefs: [[null, null], [null, null]] as [[null, null], [null, null]],
};

function makeViewer(isAnimating = false) {
    const snapshot = Camera.createDefaultSnapshot();
    const camera = { getSnapshot: () => snapshot, setState: vi.fn(), transition: { inTransition: false } };
    const viewer: PluginUIContext = Object.assign(Object.create(null), {
        canvas3d: { camera, requestDraw: vi.fn() },
        managers: { animation: { isAnimating } },
    });
    return { viewer, camera, snapshot };
}

describe('ComparisonMovie', () => {
    it('requires both chain selections', () => {
        const a = makeViewer();
        const b = makeViewer();
        render(<ComparisonMovie {...tourProps} viewerA={a.viewer} viewerB={b.viewer} chainA="CU" chainB="" onRunningChange={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /Comparison movie/ }));
        expect(screen.getByRole('button', { name: 'Preview orbit' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Export MP4' })).toBeDisabled();
    });

    it('does not interrupt a running Mol* animation', () => {
        const a = makeViewer(true);
        const b = makeViewer();
        const onRunningChange = vi.fn();
        render(<ComparisonMovie {...tourProps} viewerA={a.viewer} viewerB={b.viewer} chainA="CU" chainB="CU" onRunningChange={onRunningChange} />);
        fireEvent.click(screen.getByRole('button', { name: /Comparison movie/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Preview orbit' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Stop other Mol* animations');
        expect(onRunningChange).not.toHaveBeenCalled();
    });

    it('reports export failures and restores both cameras and sync', async () => {
        const a = makeViewer();
        const b = makeViewer();
        const onRunningChange = vi.fn();
        vi.mocked(renderComparisonMovie).mockRejectedValueOnce(new Error('Encoder failed'));
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<ComparisonMovie {...tourProps} viewerA={a.viewer} viewerB={b.viewer} chainA="CU" chainB="CU" onRunningChange={onRunningChange} />);
        fireEvent.click(screen.getByRole('button', { name: /Comparison movie/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Export MP4' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Encoder failed');
        expect(a.camera.setState).toHaveBeenCalledWith(a.snapshot, 0);
        expect(b.camera.setState).toHaveBeenCalledWith(b.snapshot, 0);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
        consoleError.mockRestore();
    });

    it('cancels export and restores the cameras', async () => {
        const a = makeViewer();
        const b = makeViewer();
        const onRunningChange = vi.fn();
        vi.mocked(renderComparisonMovie).mockImplementationOnce((_viewers, _snapshots, _axis, _seconds, signal) =>
            new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')));
            }));
        render(<ComparisonMovie {...tourProps} viewerA={a.viewer} viewerB={b.viewer} chainA="CU" chainB="CU" onRunningChange={onRunningChange} />);
        fireEvent.click(screen.getByRole('button', { name: /Comparison movie/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Export MP4' }));
        await waitFor(() => expect(renderComparisonMovie).toHaveBeenCalled());
        fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
        expect(await screen.findByText('Movie cancelled.')).toBeInTheDocument();
        expect(a.camera.setState).toHaveBeenCalledWith(a.snapshot, 0);
        expect(b.camera.setState).toHaveBeenCalledWith(b.snapshot, 0);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
    });
});
