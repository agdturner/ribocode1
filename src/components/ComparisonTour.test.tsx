import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { useState, type ComponentProps } from 'react';
import ComparisonTour from './ComparisonTour';
import { nextFrame, renderComparisonMovie } from '../utils/comparisonMovie';
import { download } from 'molstar/lib/mol-util/download';
import { applyComparisonTour, prepareComparisonTour, restoreComparisonTour, type PreparedTour, type TourStopPlan } from '../utils/comparisonTour';
import { DEFAULT_MOVIE_EXPORT_SETTINGS, type MovieExportSettings } from '../utils/comparisonMovieSettings';

vi.mock('../utils/comparisonMovie', () => ({ nextFrame: vi.fn(() => Promise.resolve(0)), renderComparisonMovie: vi.fn() }));
vi.mock('../utils/comparisonTour', async importOriginal => ({
    ...await importOriginal<typeof import('../utils/comparisonTour')>(),
    prepareComparisonTour: vi.fn(),
    applyComparisonTour: vi.fn(),
    restoreComparisonTour: vi.fn(),
}));
vi.mock('molstar/lib/mol-util/download', () => ({ download: vi.fn() }));

function viewer(): PluginUIContext {
    return Object.assign(Object.create(null), {
        canvas3d: { camera: { transition: { inTransition: false }, getSnapshot: () => Camera.createDefaultSnapshot() } },
        managers: { animation: { isAnimating: false } },
    });
}

function Tour(props: Omit<ComponentProps<typeof ComparisonTour>, 'plans' | 'onPlansChange' | 'exportSettings' | 'onExportSettingsChange'> & { initialPlans?: TourStopPlan[] }) {
    const { initialPlans = [], ...rest } = props;
    const [plans, setPlans] = useState(initialPlans);
    const [exportSettings, setExportSettings] = useState<MovieExportSettings>(DEFAULT_MOVIE_EXPORT_SETTINGS);
    return <ComparisonTour {...rest} plans={plans} onPlansChange={setPlans} exportSettings={exportSettings} onExportSettingsChange={setExportSettings} />;
}

describe('residue tour controls', () => {
    function renderRunnableTour(onRunningChange = vi.fn()) {
        const prepared = {
            stops: [{ label: ['CU', 'CU'], report: 'fit' }],
        } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        vi.mocked(applyComparisonTour).mockReturnValue(['CU', 'Realigning: CU']);
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }]}
            onRunningChange={onRunningChange} />);
        return { prepared, onRunningChange };
    }

    it('pauses on the displayed frame, resumes without counting paused time, and stops while paused', async () => {
        const frames: Array<(time: number) => void> = [];
        const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
        vi.mocked(nextFrame).mockReset()
            .mockResolvedValueOnce(0).mockResolvedValueOnce(0)
            .mockImplementation(() => new Promise(resolve => frames.push(resolve)));
        vi.mocked(applyComparisonTour).mockClear();
        vi.mocked(restoreComparisonTour).mockClear();
        const { prepared, onRunningChange } = renderRunnableTour();

        expect(screen.getByRole('heading', { name: 'Tour selected' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Preview residue tour' }));
        await waitFor(() => expect(frames).toHaveLength(1));
        now.mockReturnValue(11000);
        await act(async () => { frames.shift()!(11000); });
        expect(vi.mocked(applyComparisonTour).mock.lastCall?.[3]).toBeCloseTo(10 / 52);

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
        expect(onRunningChange).toHaveBeenCalledTimes(1);
        now.mockReturnValue(111000);
        await act(async () => { frames.shift()!(111000); });
        expect(applyComparisonTour).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Play' }));
        await waitFor(() => expect(frames).toHaveLength(1));
        now.mockReturnValue(112000);
        await act(async () => { frames.shift()!(112000); });
        expect(vi.mocked(applyComparisonTour).mock.lastCall?.[3]).toBeCloseTo(11 / 52);

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        await act(async () => { frames.shift()!(112000); });
        fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
        expect(await screen.findByText('Preview stopped.')).toBeInTheDocument();
        expect(restoreComparisonTour).toHaveBeenCalledWith(expect.anything(), prepared);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
        now.mockRestore();
        vi.mocked(nextFrame).mockReset().mockResolvedValue(0);
    });

    it('cancels export without downloading and restores the tour', async () => {
        let finishExport: ((blob: Blob) => void) | undefined;
        let signal: AbortSignal | undefined;
        vi.mocked(renderComparisonMovie).mockImplementation((_viewers, _seconds, abortSignal) => {
            signal = abortSignal;
            return new Promise(resolve => { finishExport = resolve; });
        });
        vi.mocked(restoreComparisonTour).mockClear();
        vi.mocked(download).mockClear();
        const { prepared, onRunningChange } = renderRunnableTour();

        expect(screen.getByLabelText('Export resolution')).toHaveValue('standard');
        expect(screen.getByLabelText('Frame rate')).toHaveValue('12');
        fireEvent.change(screen.getByLabelText('Export resolution'), { target: { value: 'very-high' } });
        fireEvent.change(screen.getByLabelText('Frame rate'), { target: { value: '24' } });
        expect(screen.getByText(/Total duration: 52 seconds/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        await waitFor(() => expect(finishExport).toBeDefined());
        expect(vi.mocked(renderComparisonMovie).mock.lastCall?.[6]).toEqual({ resolution: 'very-high', fps: 24 });
        expect(screen.getByLabelText('Export resolution')).toBeDisabled();
        expect(screen.getByLabelText('Frame rate')).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel export' }));
        expect(signal?.aborted).toBe(true);
        await act(async () => { finishExport!(new Blob()); });
        expect(await screen.findByText('Export cancelled.')).toBeInTheDocument();
        expect(download).not.toHaveBeenCalled();
        expect(restoreComparisonTour).toHaveBeenCalledWith(expect.anything(), prepared);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
    });

    it('uses the selected slots directly and reports fitting errors', async () => {
        const onRunningChange = vi.fn();
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(prepareComparisonTour).mockImplementationOnce(() => { throw new Error('incompatible residues'); });
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194', '196'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193', '195'] }]}
            disabled={false} onRunningChange={onRunningChange} />);
        expect(screen.getByLabelText('Movie stops')).toHaveTextContent('CU (2 residues) / CU (2 residues)');
        for (const motion of ['Orbit horizontal', 'Orbit vertical', 'Fly along axis']) expect(screen.getByLabelText(`Stop 1: ${motion}`)).toBeChecked();
        expect(screen.getByLabelText('Stop 1 duration (seconds)')).toHaveValue('48');
        expect(Array.from((screen.getByLabelText('Stop 1 duration (seconds)') as HTMLSelectElement).options, option => option.value)).toEqual(['24', '48', '96']);
        expect(screen.getByText('Total duration: 52 seconds, including 4 seconds to restore the initial view.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Preview residue tour' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('incompatible residues');
        expect(vi.mocked(prepareComparisonTour).mock.lastCall?.[2]).toEqual([{
            reference: { chainId: 'CU', residueIds: ['194', '196'] },
            moving: { chainId: 'CU', residueIds: ['193', '195'] },
        }]);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
        consoleError.mockRestore();
    });

    it('sets motions and durations for each stop', () => {
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }, { chainId: 'CP', residueIds: ['2'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }, { chainId: 'CP', residueIds: ['3'] }]}
            onRunningChange={vi.fn()} />);
        expect(screen.getByText(/Total duration: 100 seconds/)).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Stop 1 duration (seconds)'), { target: { value: '96' } });
        expect(screen.getByLabelText('Stop 2 duration (seconds)')).toHaveValue('48');
        expect(screen.getByText(/Total duration: 148 seconds/)).toBeInTheDocument();
        for (const motion of ['Orbit horizontal', 'Orbit vertical', 'Fly along axis']) fireEvent.click(screen.getByLabelText(`Stop 2: ${motion}`));
        expect(screen.getByLabelText('Stop 1: Fly along axis')).toBeChecked();
        expect(screen.getByLabelText('Stop 2 duration (seconds)')).toBeDisabled();
        expect(screen.getByText(/Total duration: 108 seconds/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Preview residue tour' })).toBeEnabled();
    });

    it('disables the tour and explains incomplete selection pairs', () => {
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }, { chainId: 'CP', residueIds: ['2'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }, { chainId: 'CP', residueIds: [] }]}
            disabled={false} onRunningChange={vi.fn()} />);
        expect(screen.getByText(/Select 2 needs/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Preview residue tour' })).toBeDisabled();
    });

    it('shows plans kept by the caller and reports changes for every stop', () => {
        const onPlansChange = vi.fn();
        render(<ComparisonTour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }, { chainId: 'CP', residueIds: ['2'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }, { chainId: 'CP', residueIds: ['3'] }]}
            plans={[{ motions: ['vertical'], seconds: 96 }]} onPlansChange={onPlansChange} onRunningChange={vi.fn()}
            exportSettings={DEFAULT_MOVIE_EXPORT_SETTINGS} onExportSettingsChange={vi.fn()} />);
        expect(screen.getByLabelText('Stop 1: Orbit horizontal')).not.toBeChecked();
        expect(screen.getByLabelText('Stop 1: Orbit vertical')).toBeChecked();
        expect(screen.getByLabelText('Stop 1 duration (seconds)')).toHaveValue('96');
        expect(screen.getByLabelText('Stop 2 duration (seconds)')).toHaveValue('48');
        fireEvent.change(screen.getByLabelText('Stop 2 duration (seconds)'), { target: { value: '24' } });
        expect(onPlansChange).toHaveBeenCalledWith([
            { motions: ['vertical'], seconds: 96 },
            { motions: ['horizontal', 'vertical', 'fly'], seconds: 24 },
        ]);
    });
});
