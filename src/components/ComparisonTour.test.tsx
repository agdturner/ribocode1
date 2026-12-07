import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import ComparisonTour from './ComparisonTour';
import { prepareComparisonTour } from '../utils/comparisonTour';

vi.mock('../utils/comparisonMovie', () => ({ nextFrame: () => Promise.resolve(0), renderComparisonMovie: vi.fn() }));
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

describe('residue tour controls', () => {
    it('uses the selected slots directly and reports fitting errors', async () => {
        const onRunningChange = vi.fn();
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(prepareComparisonTour).mockImplementationOnce(() => { throw new Error('incompatible residues'); });
        render(<ComparisonTour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194', '196'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193', '195'] }]}
            disabled={false} onRunningChange={onRunningChange} />);
        expect(screen.getByLabelText('Movie stops')).toHaveTextContent('CU (2 residues) / CU (2 residues)');
        expect(screen.getByLabelText('Tour orbit direction')).toHaveValue('both');
        expect(screen.getByLabelText('Tour duration (seconds)')).toHaveValue('48');
        expect(Array.from((screen.getByLabelText('Tour duration (seconds)') as HTMLSelectElement).options, option => option.value)).toEqual(['24', '48', '96']);
        fireEvent.click(screen.getByRole('button', { name: 'Preview residue tour' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('incompatible residues');
        expect(vi.mocked(prepareComparisonTour).mock.calls[0][2]).toEqual([{
            reference: { chainId: 'CU', residueIds: ['194', '196'] },
            moving: { chainId: 'CU', residueIds: ['193', '195'] },
        }]);
        expect(onRunningChange.mock.calls).toEqual([[true], [false]]);
        consoleError.mockRestore();
    });

    it('disables the orbit direction while flying along the chain', () => {
        render(<ComparisonTour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }]} moving={[{ chainId: 'CU', residueIds: ['193'] }]}
            disabled={false} onRunningChange={vi.fn()} />);
        expect(screen.getByLabelText('Tour style')).toHaveValue('orbit');
        expect(screen.getByLabelText('Tour orbit direction')).toBeEnabled();
        fireEvent.change(screen.getByLabelText('Tour style'), { target: { value: 'fly' } });
        expect(screen.getByLabelText('Tour orbit direction')).toBeDisabled();
    });

    it('disables the tour and explains incomplete selection pairs', () => {
        render(<ComparisonTour viewerA={viewer()} viewerB={viewer()} refs={[[ 'a', 'b' ], [ 'c', 'd' ]]} datasetNames={['6XU6', '6XU8']}
            reference={[{ chainId: 'CU', residueIds: ['194'] }, { chainId: 'CP', residueIds: ['2'] }]}
            moving={[{ chainId: 'CU', residueIds: ['193'] }, { chainId: 'CP', residueIds: [] }]}
            disabled={false} onRunningChange={vi.fn()} />);
        expect(screen.getByText(/Select 2 needs/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Preview residue tour' })).toBeDisabled();
    });
});
