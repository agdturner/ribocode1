import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Sphere3D } from 'molstar/lib/mol-math/geometry';
import { Mat4, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { ValueCell } from 'molstar/lib/mol-util/value-cell';
import { vi } from 'vitest';
import { buildFlyAxis } from './comparisonFlyPath';
import { applyComparisonTour, buildTourTimeline, restoreComparisonTour, restoreTourStopPlans, selectedTourStops, syncRenderBounds, tourInspectionFrame, tourSeconds, type PreparedTour } from './comparisonTour';

const close = (v: Vec3, expected: number[]) => expect(Array.from(v)).toEqual(expected.map(x => expect.closeTo(x, 5)));

describe('selection-based residue tours', () => {
    it('pairs occupied slots by position and rejects incomplete selections', () => {
        const left = [{ chainId: 'CU', residueIds: ['1'] }, { chainId: 'CP', residueIds: ['2'] }];
        const right = [{ chainId: 'CU', residueIds: ['3'] }, { chainId: 'CP', residueIds: ['4'] }];
        expect(selectedTourStops(left, right)).toEqual([
            { reference: { chainId: 'CU', residueIds: ['1'] }, moving: { chainId: 'CU', residueIds: ['3'] } },
            { reference: { chainId: 'CP', residueIds: ['2'] }, moving: { chainId: 'CP', residueIds: ['4'] } },
        ]);
        expect(() => selectedTourStops(left, right.slice(0, 1))).toThrow('Select 2');
        expect(() => selectedTourStops([], [])).toThrow('Select corresponding');
    });

    it('builds a timeline from each stop’s ticked motions and duration', () => {
        const tour = { stops: [{}, {}] } as unknown as PreparedTour;
        const plans = [{ motions: ['fly' as const, 'horizontal' as const, 'vertical' as const], seconds: 48 }, { motions: [], seconds: 96 }];
        const timeline = buildTourTimeline(tour, plans);
        expect(timeline.seconds).toBe(60);
        expect(tourSeconds(plans)).toBe(60);
        expect(timeline.motions).toEqual([['horizontal', 'vertical', 'fly'], []]);
        expect(timeline.segments.map(segment => segment.kind)).toEqual([
            'realign', 'zoom-in', 'horizontal', 'vertical', 'move', 'fly', 'zoom-out',
            'realign', 'zoom-in', 'pause', 'zoom-out', 'restore',
        ]);
        // Thirteen units in the first stop's 48 seconds; the empty stop is an 8 second pause.
        expect(timeline.segments[2].end - timeline.segments[2].start).toBeCloseTo(48 * 3 / 13);
        expect(timeline.segments[6].end).toBeCloseTo(48);
        expect(timeline.segments[10].end).toBeCloseTo(56);
        expect(timeline.segments[11]).toMatchObject({ start: 56, end: 60, stop: -1 });
    });

    it('restores saved stop plans, replacing invalid motions and durations with defaults', () => {
        expect(restoreTourStopPlans(undefined)).toEqual([]);
        expect(restoreTourStopPlans([
            { motions: ['fly', 'spin', 'horizontal'], seconds: 24 },
            { motions: [], seconds: 12 },
            null,
        ])).toEqual([
            { motions: ['horizontal', 'fly'], seconds: 24 },
            { motions: [], seconds: 48 },
            { motions: ['horizontal', 'vertical', 'fly'], seconds: 48 },
        ]);
    });

    it('skips or replaces flights at stops with no clear long axis', () => {
        const tour = { stops: [{ flyFallback: 'compact' }, { flyFallback: 'compact' }] } as unknown as PreparedTour;
        const timeline = buildTourTimeline(tour, [{ motions: ['vertical', 'fly'], seconds: 24 }, { motions: ['fly'], seconds: 24 }]);
        expect(timeline.motions).toEqual([['vertical'], ['horizontal', 'vertical']]);
        expect(timeline.notes).toEqual(['compact, so fly along axis is skipped', 'compact, so this stop orbits instead']);
        expect(timeline.seconds).toBe(52);
    });

    it('inserts a close-up into outbound flight and resumes the same track', () => {
        const states: Camera.Snapshot[][] = [[], []];
        const viewers = [0, 1].map(i => ({ canvas3d: {
            props: { camera: { manualReset: true } }, requestDraw: vi.fn(),
            camera: { setState: (state: Camera.Snapshot) => states[i].push(state) },
        } })) as unknown as [PluginUIContext, PluginUIContext];
        const atoms = Array.from({ length: 5 }, (_, i) => ({
            residueId: String(i + 1), component: 'ALA', atomName: 'CA', position: Vec3.create(i * 3.8, 0, 0),
        }));
        const track = buildFlyAxis([{ atoms, chainId: 'CU' }], { hintView: Vec3.create(0, 0, -1), hintUp: Vec3.create(0, 1, 0) });
        const view = { ...Camera.createDefaultSnapshot(), target: track.start, position: Vec3.add(Vec3(), track.start, Vec3.create(0, 0, 50)) };
        const closeUp = { ...view, target: Vec3.create(7, 2, 0), position: Vec3.create(7, 2, 20) };
        const stop = { label: ['CU', 'CU'], transforms: [Mat4.identity(), Mat4.identity()], focus: [view, view],
            tracks: [track, track], flyStart: [view, view], inspections: [{ visit: 0, fraction: 0.5, focus: [closeUp, closeUp], label: ['CU 2', 'CU 3'] }], report: '' };
        const tour = { stops: [stop], full: [view, view], representations: [] } as unknown as PreparedTour;
        const timeline = buildTourTimeline(tour, [{ motions: ['fly'], seconds: 6 }]);
        expect(timeline.seconds).toBeCloseTo(18);
        const segments = timeline.segments;
        expect(segments.map(segment => segment.kind)).toEqual(['realign', 'zoom-in', 'fly', 'inspect-in', 'inspect', 'inspect-out', 'fly', 'zoom-out', 'restore']);
        const at = (second: number) => applyComparisonTour(viewers, tour, timeline, second / timeline.seconds);
        const begin = segments[3].start;
        const end = segments[5].end;
        at(begin - 0.00001);
        const before = states[0].at(-1)!;
        expect(tourInspectionFrame(timeline, begin / timeline.seconds)).toBe(true);
        expect(at(segments[4].start + 1)).toEqual(['CU 2', 'Inspecting: CU 3']);
        close(states[0].at(-1)!.target, [7, 2, 0]);
        at(end + 0.00001);
        expect(Vec3.distance(states[0].at(-1)!.target, before.target)).toBeLessThan(0.001);
        expect(tourInspectionFrame(timeline, (end + 0.00001) / timeline.seconds)).toBe(false);
    });

    it('orbits only the inspected viewer and adds four seconds per direction', () => {
        const states: Camera.Snapshot[][] = [[], []];
        const viewers = [0, 1].map(i => ({ canvas3d: {
            props: { camera: { manualReset: true } }, requestDraw: vi.fn(),
            camera: { setState: (state: Camera.Snapshot) => states[i].push(state) },
        } })) as unknown as [PluginUIContext, PluginUIContext];
        const atoms = Array.from({ length: 5 }, (_, i) => ({
            residueId: String(i + 1), component: 'ALA', atomName: 'CA', position: Vec3.create(i * 3.8, 0, 0),
        }));
        const track = buildFlyAxis([{ atoms, chainId: 'CU' }], { hintView: Vec3.create(0, 0, -1), hintUp: Vec3.create(0, 1, 0) });
        const view = { ...Camera.createDefaultSnapshot(), target: track.start, position: Vec3.add(Vec3(), track.start, Vec3.create(0, 0, 50)) };
        const closeUp = { ...view, target: Vec3.create(7, 2, 0), position: Vec3.create(7, 2, 20) };
        const stop = { label: ['CU', 'CU'], transforms: [Mat4.identity(), Mat4.identity()], focus: [view, view],
            tracks: [track, track], flyStart: [view, view],
            inspections: [{ visit: 0, fraction: 0.5, focus: [closeUp, undefined], label: ['CU 2', 'No matched residue'], orbits: ['horizontal', 'vertical'] }], report: '' };
        const tour = { stops: [stop], full: [view, view], representations: [] } as unknown as PreparedTour;
        const timeline = buildTourTimeline(tour, [{ motions: ['fly'], seconds: 6 }]);
        expect(timeline.seconds).toBe(26);
        const horizontal = timeline.segments.find(segment => segment.kind === 'inspect-horizontal')!;
        const vertical = timeline.segments.find(segment => segment.kind === 'inspect-vertical')!;
        expect(horizontal.end - horizontal.start).toBe(4);
        expect(vertical.end - vertical.start).toBe(4);
        const at = (second: number) => applyComparisonTour(viewers, tour, timeline, second / timeline.seconds);
        at(horizontal.start);
        const stationary = states[1].at(-1)!;
        at(horizontal.start + 2);
        expect(Vec3.distance(states[0].at(-1)!.position, closeUp.position)).toBeGreaterThan(30);
        close(states[1].at(-1)!.position, Array.from(stationary.position));
        expect(tourInspectionFrame(timeline, (vertical.start + 1) / timeline.seconds)).toBe(true);
        at(vertical.end - 0.00001);
        expect(Vec3.distance(states[0].at(-1)!.position, closeUp.position)).toBeLessThan(0.001);
    });

    it('moves render culling bounds with the transformed representation', () => {
        const transform = Mat4.fromTranslation(Mat4(), Vec3.create(100, 0, 0));
        const invariant = Sphere3D.create(Vec3.zero(), 5);
        const values = {
            aTransform: ValueCell.create(new Float32Array(transform)),
            boundingSphere: ValueCell.create(Sphere3D.clone(invariant)),
            instanceCount: ValueCell.create(1),
            invariantBoundingSphere: ValueCell.create(invariant),
        };

        syncRenderBounds({ renderObjects: [{ values }] } as any);

        expect(Array.from(values.boundingSphere.ref.value.center)).toEqual([100, 0, 0]);
        expect(values.boundingSphere.ref.value.radius).toBe(5);
    });

    it('restores representations, cameras and each viewer’s manual reset setting', () => {
        const makeCanvas = () => ({
            update: vi.fn(), commit: vi.fn(), camera: { setState: vi.fn() },
            setProps: vi.fn(), requestDraw: vi.fn(),
        });
        const canvases = [makeCanvas(), makeCanvas()];
        const viewers = canvases.map(canvas3d => ({ canvas3d })) as unknown as [PluginUIContext, PluginUIContext];
        const repr = { setState: vi.fn() };
        const original = [Camera.createDefaultSnapshot(), Camera.createDefaultSnapshot()] as PreparedTour['original'];
        const tour = {
            original, full: original, stops: [], manualReset: [false, true],
            representations: [{ repr, transform: Mat4.identity(), viewer: viewers[0] }],
        } as unknown as PreparedTour;

        restoreComparisonTour(viewers, tour);

        expect(repr.setState).toHaveBeenCalledWith({ transform: tour.representations[0].transform });
        expect(canvases[0].update).toHaveBeenCalledWith(repr, true);
        canvases.forEach((canvas, i) => {
            expect(canvas.commit).toHaveBeenCalledWith(true);
            expect(canvas.camera.setState).toHaveBeenCalledWith(original[i], 0);
            expect(canvas.setProps).toHaveBeenCalledWith({ camera: { manualReset: i === 1 } });
        });
    });

    it('restores manual reset and the other viewer even when camera restoration fails', () => {
        const canvases = [0, 1].map(() => ({
            commit: vi.fn(), camera: { setState: vi.fn() }, setProps: vi.fn(), requestDraw: vi.fn(),
        }));
        canvases[0].camera.setState.mockImplementation(() => { throw new Error('camera failed'); });
        const viewers = canvases.map(canvas3d => ({ canvas3d })) as unknown as [PluginUIContext, PluginUIContext];
        const tour = {
            original: [Camera.createDefaultSnapshot(), Camera.createDefaultSnapshot()],
            full: [Camera.createDefaultSnapshot(), Camera.createDefaultSnapshot()],
            manualReset: [false, true], representations: [], stops: [],
        } as PreparedTour;

        expect(() => restoreComparisonTour(viewers, tour)).toThrow('camera failed');
        expect(canvases[0].setProps).toHaveBeenCalledWith({ camera: { manualReset: false } });
        expect(canvases[1].camera.setState).toHaveBeenCalled();
        expect(canvases[1].setProps).toHaveBeenCalledWith({ camera: { manualReset: true } });
    });

    it('orders multiple visits by flight position, retaining all visits at the same position', () => {
        const view = Camera.createDefaultSnapshot();
        const tour = { stops: [{ inspections: [
            { visit: 0, fraction: 0.8, focus: [view, view], label: ['A', 'A'] },
            { visit: 1, fraction: 0.2, focus: [view, view], label: ['B', 'B'] },
            { visit: 2, fraction: 0.2, focus: [view, view], label: ['C', 'C'] },
        ] }] } as unknown as PreparedTour;
        const timeline = buildTourTimeline(tour, [{ motions: ['fly'], seconds: 24 }]);
        expect(timeline.seconds).toBe(52);
        expect(timeline.segments.filter(segment => segment.kind === 'inspect').map(segment => segment.visit))
            .toEqual([1, 2, 0]);
    });

    it('tracks the axis out, turns 180 degrees and tracks back', () => {
        const states: Camera.Snapshot[][] = [[], []];
        const viewers = [0, 1].map(i => ({ canvas3d: {
            props: { camera: { manualReset: true } }, setProps: vi.fn(), requestDraw: vi.fn(), update: vi.fn(),
            camera: { setState: (state: Camera.Snapshot) => states[i].push(state) },
        } })) as unknown as [PluginUIContext, PluginUIContext];
        const hint = { hintView: Vec3.create(0, 0, -1), hintUp: Vec3.create(0, 1, 0) };
        const track = (offset: number) => buildFlyAxis([{ atoms: Array.from({ length: 5 }, (_, i) => ({
            residueId: String(i + 1), component: 'ALA', atomName: 'CA', position: Vec3.create(offset + i * 3.8, 0, 0),
        })), chainId: 'CU' }], hint);
        const view = { ...Camera.createDefaultSnapshot(), target: Vec3.zero(), position: Vec3.create(0, 0, 50), up: Vec3.create(0, 1, 0) };
        const flyStart = (offset: number) => ({ ...view, target: track(offset).start, position: Vec3.add(Vec3(), track(offset).start, Vec3.create(0, 0, 50)) });
        const stop = { label: ['CU', 'CU'], transforms: [Mat4.identity(), Mat4.identity()], focus: [view, view],
            tracks: [track(0), track(100)], flyStart: [flyStart(0), flyStart(100)], report: '' };
        const tour = { full: [view, view], original: [view, view], manualReset: [true, true], representations: [], stops: [stop] } as unknown as PreparedTour;
        // One second per unit: realign, zoom in, three units of flight, zoom out, then a four second restore.
        const timeline = buildTourTimeline(tour, [{ motions: ['fly'], seconds: 6 }]);
        const at = (unit: number) => applyComparisonTour(viewers, tour, timeline, unit / 10);
        const last = (i: number) => states[i].at(-1)!;
        expect(at(2)).toEqual(['CU ALA 1', 'Tracking: CU ALA 1']);
        expect(last(1).target[0]).toBeCloseTo(100.76);
        // Timeline: out 2–3.25, turn 3.25–3.75, back 3.75–5.
        expect(at(3.5)).toEqual(['CU ALA 5', 'Turning: CU ALA 5']);
        expect(last(0).position[2]).toBeCloseTo(0);
        expect(at(3.76)[1]).toBe('Tracking: CU ALA 5 (return)');
        expect(last(0).position[2]).toBeCloseTo(-50);
        expect(last(0).position[0]).toBeCloseTo(last(0).target[0]);
        expect(at(4.9999)).toEqual(['CU ALA 1', 'Tracking: CU ALA 1 (return)']);
        expect(at(5)[1]).toBe('Zooming out: CU');
        expect(last(1).target[0]).toBeCloseTo(100.76);
        expect(last(1).position[2]).toBeCloseTo(-50);
        at(6);
        close(last(0).target, [0, 0, 0]);
    });

    it('orbits each ticked direction in turn and pauses at stops without motions', () => {
        const states: Camera.Snapshot[] = [];
        const viewers = [0, 1].map(() => ({ canvas3d: {
            props: { camera: { manualReset: true } }, setProps: vi.fn(), requestDraw: vi.fn(), update: vi.fn(),
            camera: { setState: (state: Camera.Snapshot) => states.push(state) },
        } })) as unknown as [PluginUIContext, PluginUIContext];
        const view = { ...Camera.createDefaultSnapshot(), target: Vec3.zero(), position: Vec3.create(0, 0, 50), up: Vec3.create(0, 1, 0) };
        const stop = { label: ['CU', 'CU'], transforms: [Mat4.identity(), Mat4.identity()], focus: [view, view], report: '' };
        const tour = { full: [view, view], original: [view, view], manualReset: [true, true], representations: [],
            stops: [stop, { ...stop, label: ['CP', 'CP'] }] } as unknown as PreparedTour;
        // Stop 1: realign 0–1, zoom in 1–2, horizontal 2–5, vertical 5–8, zoom out 8–9; stop 2 pauses 9–17; restore 17–21.
        const timeline = buildTourTimeline(tour, [{ motions: ['horizontal', 'vertical'], seconds: 9 }, { motions: [], seconds: 48 }]);
        const at = (second: number) => applyComparisonTour(viewers, tour, timeline, second / timeline.seconds);
        expect(at(3.5)).toEqual(['CU', 'Orbiting horizontally: CU']);
        expect(states.at(-1)!.position[2]).toBeCloseTo(-50);
        expect(at(6.5)).toEqual(['CU', 'Orbiting vertically: CU']);
        expect(states.at(-1)!.up[1]).toBeCloseTo(-1);
        expect(at(13)).toEqual(['CP', 'Paused: CP']);
        expect(at(20)).toEqual(['Full extent', 'Restoring alignment']);
    });
});
