import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { useState, type ComponentProps } from 'react';
import ComparisonTour from './ComparisonTour';
import { prepareComparisonTour, type TourStopPlan } from '../utils/comparisonTour';

vi.mock('../utils/comparisonMovie', () => ({ MOVIE_FPS: 12, nextFrame: () => Promise.resolve(0), renderComparisonMovie: vi.fn() }));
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

function Tour(props: Omit<ComponentProps<typeof ComparisonTour>, 'plans' | 'onPlansChange'> & { initialPlans?: TourStopPlan[] }) {
    const { initialPlans = [], ...rest } = props;
    const [plans, setPlans] = useState(initialPlans);
    return <ComparisonTour {...rest} plans={plans} onPlansChange={setPlans} />;
}

describe('residue tour controls', () => {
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
        expect(vi.mocked(prepareComparisonTour).mock.calls[0][2]).toEqual([{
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
            plans={[{ motions: ['vertical'], seconds: 96 }]} onPlansChange={onPlansChange} onRunningChange={vi.fn()} />);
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
