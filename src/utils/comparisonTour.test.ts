import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Sphere3D } from 'molstar/lib/mol-math/geometry';
import { Mat4, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { ValueCell } from 'molstar/lib/mol-util/value-cell';
import { vi } from 'vitest';
import { buildFlyAxis } from './comparisonFlyPath';
import { applyComparisonTour, restoreComparisonTour, selectedTourStops, syncRenderBounds, tourOrbitSnapshot, type PreparedTour } from './comparisonTour';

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

    it('performs two orthogonal full orbits continuously and returns to the focus view', () => {
        const snapshot = { ...Camera.createDefaultSnapshot(), target: Vec3.zero(),
            position: Vec3.create(0, 0, 10), up: Vec3.create(0, 1, 0) };
        const horizontal = tourOrbitSnapshot(snapshot, 'both', 0.25);
        const vertical = tourOrbitSnapshot(snapshot, 'both', 0.75);
        expect(horizontal.position[0]).toBeCloseTo(0);
        expect(horizontal.position[2]).toBeCloseTo(-10);
        expect(vertical.position[2]).toBeCloseTo(-10);
        expect(vertical.up[1]).toBeCloseTo(-1);
        for (const phase of [0, 0.5, 1]) {
            const result = tourOrbitSnapshot(snapshot, 'both', phase);
            expect(Vec3.distance(result.position, snapshot.position)).toBeLessThan(1e-5);
            expect(Vec3.distance(result.up, snapshot.up)).toBeLessThan(1e-5);
        }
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
        // Seven timeline units: realign, zoom in, three units of flight, zoom out, restore.
        const at = (unit: number) => applyComparisonTour(viewers, tour, 'fly', unit / 7);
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

    it('orbits stops with no clear long axis in fly mode', () => {
        const viewers = [0, 1].map(() => ({ canvas3d: {
            props: { camera: { manualReset: true } }, setProps: vi.fn(), requestDraw: vi.fn(), update: vi.fn(), camera: { setState: vi.fn() },
        } })) as unknown as [PluginUIContext, PluginUIContext];
        const view = { ...Camera.createDefaultSnapshot(), target: Vec3.zero(), position: Vec3.create(0, 0, 50), up: Vec3.create(0, 1, 0) };
        const tour = { full: [view, view], original: [view, view], manualReset: [true, true], representations: [],
            stops: [{ label: ['CU', 'CU'], transforms: [Mat4.identity(), Mat4.identity()], focus: [view, view], flyFallback: 'compact' }],
        } as unknown as PreparedTour;
        expect(applyComparisonTour(viewers, tour, 'fly', 3 / 7)[1]).toBe('Orbiting: CU');
    });
});
