import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Mat4, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { useState, type ComponentProps } from 'react';
import ComparisonTour from './ComparisonTour';
import { nextFrame, renderComparisonMovie } from '../utils/comparisonMovie';
import { download } from 'molstar/lib/mol-util/download';
import { applyComparisonTour, buildTourTimeline, prepareComparisonTour, prepareTourInspection, restoreComparisonTour, type PreparedTour, type TourStopPlan } from '../utils/comparisonTour';
import { DEFAULT_MOVIE_EXPORT_SETTINGS, type MovieExportSettings } from '../utils/comparisonMovieSettings';

vi.mock('../utils/comparisonMovie', () => ({ nextFrame: vi.fn(() => Promise.resolve(0)), renderComparisonMovie: vi.fn() }));
vi.mock('../utils/comparisonTour', async importOriginal => ({
    ...await importOriginal<typeof import('../utils/comparisonTour')>(),
    prepareComparisonTour: vi.fn(),
    prepareTourInspection: vi.fn(),
    applyComparisonTour: vi.fn(),
    restoreComparisonTour: vi.fn(),
}));
const inspection = vi.hoisted(() => ({ add: vi.fn(), dispose: vi.fn(), setVisible: vi.fn() }));
vi.mock('../utils/comparisonTourInspection', () => ({
    MovieInspection: class {
        add = inspection.add;
        dispose = inspection.dispose;
        setVisible = inspection.setVisible;
    },
}));
vi.mock('molstar/lib/mol-util/download', () => ({ download: vi.fn() }));
vi.mock('../utils/residue', async importOriginal => ({
    ...await importOriginal<typeof import('../utils/residue')>(),
    getResidueInfo: () => ({ residueLabels: new Map(['194', '196', '193', '195', '10', '11'].map(id =>
        [id, { id, name: `ALA ${id}`, compId: 'ALA', seqNumber: Number(id), insCode: '' }])) }),
}));
vi.mock('../utils/movieInspectionItinerary', () => ({
    buildInspectionItinerary: (_a: unknown, _b: unknown, _c: unknown, _d: unknown, left: string[], right: string[]) => ({
        visits: Array.from({ length: Math.max(left.length, right.length) }, (_, index) => ({
            reference: left[index], moving: right[index],
        })),
        method: 'Test correspondence',
    }),
}));

function choose(stop: number, side: string, value: string) {
    const group = screen.getByRole('group', { name: `Stop ${stop}: ${side} inspection residues` });
    const select = within(group).getByLabelText('Select residues') as HTMLSelectElement;
    for (const option of select.options) option.selected = option.value === value;
    fireEvent.change(select);
}

function viewer(): PluginUIContext {
    return Object.assign(Object.create(null), {
        canvas3d: { camera: { transition: { inTransition: false }, getSnapshot: () => Camera.createDefaultSnapshot() } },
        managers: {
            animation: { isAnimating: false },
            structure: { hierarchy: { current: { structures: ['a', 'b', 'c', 'd'].map(ref => ({
                cell: { transform: { ref }, obj: { data: {} } },
            })) } } },
        },
    });
}

function Tour(props: Omit<ComponentProps<typeof ComparisonTour>, 'plans' | 'onPlansChange' | 'inspectionPlans' | 'onInspectionPlansChange' | 'exportSettings' | 'onExportSettingsChange'> & { initialPlans?: TourStopPlan[] }) {
    const { initialPlans = [], ...rest } = props;
    const [plans, setPlans] = useState(initialPlans);
    const [inspectionPlans, setInspectionPlans] = useState<ComponentProps<typeof ComparisonTour>['inspectionPlans']>({});
    const [exportSettings, setExportSettings] = useState<MovieExportSettings>(DEFAULT_MOVIE_EXPORT_SETTINGS);
    return <ComparisonTour {...rest} plans={plans} onPlansChange={setPlans} inspectionPlans={inspectionPlans} onInspectionPlansChange={setInspectionPlans} exportSettings={exportSettings} onExportSettingsChange={setExportSettings} />;
}

describe('residue tour controls', () => {
    beforeEach(() => {
        inspection.add.mockReset().mockResolvedValue(undefined);
        inspection.dispose.mockReset().mockResolvedValue(undefined);
        inspection.setVisible.mockReset();
        vi.mocked(prepareTourInspection).mockImplementation((_viewers, _refs, tour, index, input, visit, visitIndex, orbits) => {
            const stop = tour.stops[index];
            (stop.inspections ??= []).push({
                visit: visitIndex, fraction: 0.5, focus: [undefined, undefined], orbits,
                label: [`${input.reference.chainId} ${visit.reference ?? ''}`, `${input.moving.chainId} ${visit.moving ?? ''}`],
            });
        });
    });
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

    it('suspends interaction on resume, transitions moved cameras, and cancels during the transition', async () => {
        const frames: Array<(time: number) => void> = [];
        vi.mocked(nextFrame).mockReset().mockResolvedValueOnce(0).mockResolvedValueOnce(0)
            .mockImplementation(() => new Promise(resolve => frames.push(resolve)));
        const a = viewer();
        const b = viewer();
        const snapshot = Camera.createDefaultSnapshot();
        let current = Camera.copySnapshot(Camera.createDefaultSnapshot(), snapshot);
        const setState = vi.fn();
        a.canvas3d!.camera.getSnapshot = () => current;
        a.canvas3d!.camera.setState = setState;
        b.canvas3d!.camera.setState = vi.fn();
        const onPauseChange = vi.fn();
        const prepared = { stops: [{ label: ['CU', 'CU'], report: 'fit' }] } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        render(<Tour viewerA={a} viewerB={b} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['A', 'B']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }]} moving={[{ chainId: 'CU', residueIds: ['193'] }]}
            onRunningChange={vi.fn()} onPauseChange={onPauseChange} />);
        fireEvent.click(screen.getByRole('button', { name: 'Preview residue tour' }));
        await waitFor(() => expect(frames).toHaveLength(1));
        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        await act(async () => { frames.shift()!(0); });
        await waitFor(() => expect(onPauseChange).toHaveBeenLastCalledWith(true));
        current = { ...current, position: Vec3.create(15, 5, 10) };
        fireEvent.click(screen.getByRole('button', { name: 'Play' }));
        expect(onPauseChange).toHaveBeenLastCalledWith(false);
        await waitFor(() => expect(frames).toHaveLength(1));
        await act(async () => { frames.shift()!(0); });
        expect(setState).toHaveBeenCalledWith(snapshot, 750);
        expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
        expect(await screen.findByText('Preview stopped.')).toBeInTheDocument();
        expect(restoreComparisonTour).toHaveBeenCalledWith(expect.anything(), prepared);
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

    it('waits for inspection details before capturing a frame and disposes them after cancellation', async () => {
        let finishSetup: (() => void) | undefined;
        inspection.add.mockImplementationOnce(() => new Promise<void>(resolve => { finishSetup = resolve; }));
        const prepared = {
            stops: [{ label: ['CU', 'CU'], report: 'fit', transforms: [Mat4.identity(), Mat4.identity()] }],
        } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        vi.mocked(renderComparisonMovie).mockImplementation(async (_viewers, _seconds, _signal, _progress, _names, apply) => {
            await apply(0.65);
            return new Blob(['movie']);
        });
        const onRunningChange = vi.fn();
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194', '196'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193', '195'] }]} onRunningChange={onRunningChange} />);
        fireEvent.click(screen.getByLabelText('Stop 1: Visit selected residues during flight'));
        choose(1, 'AlignedTo', '196');
        choose(1, 'Aligned', '193');
        expect(screen.getByText(/Total duration: 60 seconds/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        await waitFor(() => expect(finishSetup).toBeDefined());
        expect(prepareTourInspection).toHaveBeenCalledWith(expect.anything(), [['a', 'b'], ['c', 'd']], prepared, 0,
            expect.anything(), { reference: '196', moving: '193' }, 0, []);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel export' }));
        await act(async () => { finishSetup!(); });
        expect(await screen.findByText('Export cancelled.')).toBeInTheDocument();
        expect(inspection.add).toHaveBeenCalledTimes(1);
        expect(inspection.dispose).toHaveBeenCalledTimes(1);
        expect(restoreComparisonTour).toHaveBeenCalledWith(expect.anything(), prepared);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
    });

    it('shows inspection detail only on export frames in the visit', async () => {
        const transform = Mat4.fromTranslation(Mat4(), Vec3.create(1, 2, 3));
        const prepared = {
            stops: [{ label: ['CU', 'CU'], report: 'fit', transforms: [Mat4.identity(), transform],
                }],
        } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        vi.mocked(applyComparisonTour).mockReturnValue(['CU 194', 'Inspecting: CU 193']);
        vi.mocked(renderComparisonMovie).mockImplementation(async (_viewers, seconds, _signal, _progress, _names, apply) => {
            expect(seconds).toBeCloseTo(60);
            await apply(0.65);
            expect(inspection.setVisible).toHaveBeenLastCalledWith(true, transform);
            await apply(0.8);
            expect(inspection.dispose).toHaveBeenCalledTimes(1);
            return new Blob(['movie']);
        });
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }]} onRunningChange={vi.fn()} />);
        fireEvent.click(screen.getByLabelText('Stop 1: Visit selected residues during flight'));
        choose(1, 'AlignedTo', '194');
        choose(1, 'Aligned', '193');
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        expect(await screen.findByText('Movie rendered. Your download should start shortly.')).toBeInTheDocument();
        expect(inspection.add).toHaveBeenCalledTimes(2);
        expect(inspection.dispose).toHaveBeenCalledTimes(1);
    });

    it('can clear stale inspection selections after the parent residue selection changes', () => {
        const viewerA = viewer();
        const viewerB = viewer();
        const props = { viewerA, viewerB, refs: [['a', 'b'], ['c', 'd']] as [[string, string], [string, string]],
            datasetNames: ['6XU6', '6XU8'] as [string, string], moving: [{ chainId: 'CU', residueIds: ['193'] }],
            onRunningChange: vi.fn() };
        const { rerender } = render(<Tour {...props} reference={[{ chainId: 'CU', residueIds: ['194', '196'] }]} />);
        fireEvent.click(screen.getByLabelText('Stop 1: Visit selected residues during flight'));
        choose(1, 'AlignedTo', '194');
        rerender(<Tour {...props} reference={[{ chainId: 'CU', residueIds: ['196'] }]} />);
        expect(screen.getByRole('alert')).toHaveTextContent('no longer in the tour selection');
        expect(screen.getByText('Total duration unavailable until inspection selections are corrected.')).toBeInTheDocument();
        const group = within(screen.getByRole('group', { name: 'Stop 1: AlignedTo inspection residues' }));
        fireEvent.click(group.getByRole('button', { name: 'Clear' }));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByText(/Total duration: 52 seconds/)).toBeInTheDocument();
    });

    it('creates and disposes each of several visits at the same stop', async () => {
        const prepared = {
            stops: [{ label: ['CU', 'CU'], report: 'fit', transforms: [Mat4.identity(), Mat4.identity()] }],
        } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        const plans: TourStopPlan[] = [{ motions: ['fly'], seconds: 24 }];
        vi.mocked(renderComparisonMovie).mockImplementation(async (_viewers, seconds, _signal, _progress, _names, apply) => {
            const visits = buildTourTimeline(prepared, plans).segments.filter(segment => segment.kind === 'inspect');
            expect(visits).toHaveLength(2);
            expect(seconds).toBe(44);
            await apply((visits[0].start + 1) / seconds);
            await apply((visits[1].start + 1) / seconds);
            await apply(1);
            return new Blob(['movie']);
        });
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194', '196'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193', '195'] }]} initialPlans={plans} onRunningChange={vi.fn()} />);
        fireEvent.click(screen.getByLabelText('Stop 1: Visit selected residues during flight'));
        for (const side of ['AlignedTo', 'Aligned']) {
            const group = within(screen.getByRole('group', { name: `Stop 1: ${side} inspection residues` }));
            fireEvent.click(group.getByRole('button', { name: 'Select All' }));
        }
        expect(screen.getByText(/Total duration: 44 seconds/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        expect(await screen.findByText('Movie rendered. Your download should start shortly.')).toBeInTheDocument();
        expect(inspection.add).toHaveBeenCalledTimes(4);
        expect(inspection.dispose).toHaveBeenCalledTimes(2);
    });

    it('exports the selected inspection orbits for every visit', async () => {
        const prepared = { stops: [{ label: ['CU', 'CU'], report: 'fit', transforms: [Mat4.identity(), Mat4.identity()] }] } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        const plans: TourStopPlan[] = [{ motions: ['fly'], seconds: 24 }];
        vi.mocked(renderComparisonMovie).mockImplementation(async (_viewers, seconds, _signal, _progress, _names, apply) => {
            const timeline = buildTourTimeline(prepared, plans);
            expect(seconds).toBe(60);
            const orbits = timeline.segments.filter(segment => segment.kind === 'inspect-horizontal' || segment.kind === 'inspect-vertical');
            expect(orbits.map(segment => segment.kind)).toEqual([
                'inspect-horizontal', 'inspect-vertical', 'inspect-horizontal', 'inspect-vertical',
            ]);
            for (const orbit of orbits) await apply((orbit.start + 1) / seconds);
            return new Blob(['movie']);
        });
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['A', 'B']}
            reference={[{ chainId: 'CU', residueIds: ['194', '196'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193', '195'] }]}
            initialPlans={plans} onRunningChange={vi.fn()} />);
        fireEvent.click(screen.getByLabelText('Stop 1: Visit selected residues during flight'));
        for (const side of ['AlignedTo', 'Aligned']) {
            fireEvent.click(within(screen.getByRole('group', { name: `Stop 1: ${side} inspection residues` }))
                .getByRole('button', { name: 'Select All' }));
        }
        fireEvent.click(screen.getByLabelText('Stop 1: Inspection orbit horizontal'));
        fireEvent.click(screen.getByLabelText('Stop 1: Inspection orbit vertical'));
        expect(screen.getByText(/Total duration: 60 seconds/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        expect(await screen.findByText('Movie rendered. Your download should start shortly.')).toBeInTheDocument();
    });

    it('prepares and shows separate inspection visits for both chain stops', async () => {
        const transforms = [Mat4.fromTranslation(Mat4(), Vec3.create(1, 0, 0)), Mat4.fromTranslation(Mat4(), Vec3.create(2, 0, 0))];
        const prepared = {
            stops: ['CU', 'CP'].map((chain, index) => ({
                label: [chain, chain], report: 'fit', transforms: [Mat4.identity(), transforms[index]],
            })),
        } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        const plans: TourStopPlan[] = [{ motions: ['fly'], seconds: 24 }, { motions: ['fly'], seconds: 24 }];
        vi.mocked(renderComparisonMovie).mockImplementation(async (_viewers, seconds, _signal, _progress, _names, apply) => {
            const visits = buildTourTimeline(prepared, plans).segments.filter(segment => segment.kind === 'inspect');
            expect(visits).toHaveLength(2);
            expect(seconds).toBeCloseTo(68);
            await apply((visits[0].start + 1) / seconds);
            await apply((visits[1].start + 1) / seconds);
            await apply(1);
            return new Blob(['movie']);
        });
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }, { chainId: 'CP', residueIds: ['10'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }, { chainId: 'CP', residueIds: ['11'] }]}
            initialPlans={plans} onRunningChange={vi.fn()} />);
        for (const [stop, left, right] of [[1, '194', '193'], [2, '10', '11']] as const) {
            fireEvent.click(screen.getByLabelText(`Stop ${stop}: Visit selected residues during flight`));
            choose(stop, 'AlignedTo', left);
            choose(stop, 'Aligned', right);
        }
        expect(screen.getByText(/Total duration: 68 seconds/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        expect(await screen.findByText('Movie rendered. Your download should start shortly.')).toBeInTheDocument();
        expect(inspection.add.mock.calls.map(call => call.slice(2))).toEqual([
            ['CU', '194', false], ['CU', '193', true], ['CP', '10', false], ['CP', '11', true],
        ]);
        expect(inspection.setVisible.mock.calls).toEqual([
            [true, transforms[0]], [true, transforms[1]],
        ]);
        expect(inspection.dispose).toHaveBeenCalledTimes(2);
    });

    it('cleans up every prepared visit if a later stop fails during setup', async () => {
        inspection.add.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new Error('Inspection setup failed'));
        const prepared = {
            stops: ['CU', 'CP'].map(chain => ({ label: [chain, chain], report: 'fit', transforms: [Mat4.identity(), Mat4.identity()] })),
        } as unknown as PreparedTour;
        vi.mocked(prepareComparisonTour).mockReturnValue(prepared);
        const plans: TourStopPlan[] = [{ motions: ['fly'], seconds: 24 }, { motions: ['fly'], seconds: 24 }];
        vi.mocked(renderComparisonMovie).mockImplementation(async (_viewers, seconds, _signal, _progress, _names, apply) => {
            const visits = buildTourTimeline(prepared, plans).segments.filter(segment => segment.kind === 'inspect');
            await apply((visits[0].start + 1) / seconds);
            await apply((visits[1].start + 1) / seconds);
            return new Blob();
        });
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<Tour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }, { chainId: 'CP', residueIds: ['10'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }, { chainId: 'CP', residueIds: ['11'] }]} initialPlans={plans} onRunningChange={vi.fn()} />);
        for (const [stop, left, right] of [[1, '194', '193'], [2, '10', '11']] as const) {
            fireEvent.click(screen.getByLabelText(`Stop ${stop}: Visit selected residues during flight`));
            choose(stop, 'AlignedTo', left);
            choose(stop, 'Aligned', right);
        }
        fireEvent.click(screen.getByRole('button', { name: 'Export residue tour MP4' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Inspection setup failed');
        await waitFor(() => expect(inspection.dispose).toHaveBeenCalledTimes(2));
        expect(restoreComparisonTour).toHaveBeenCalledWith(expect.anything(), prepared);
        expect(renderComparisonMovie).toHaveBeenCalled();
        consoleError.mockRestore();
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
            inspectionPlans={{}} onInspectionPlansChange={vi.fn()}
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
