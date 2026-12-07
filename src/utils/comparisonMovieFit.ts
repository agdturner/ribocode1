import { alignDatasetsGeneral } from 'molstar/lib/extensions/ribocode/utils/geometry';
import { Mat4, Quat, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { Column } from 'molstar/lib/mol-data/db';
import { Structure, Unit } from 'molstar/lib/mol-model/structure';
import { resolveChainIndices } from './chain';
import { parseResidueSelectionId, residueSelectionId } from './residue';

export interface MovieFitAtom {
    residueId: string;
    component: string;
    atomName: string;
    element?: string;
    position: Vec3;
}

export interface MovieAtomSelection {
    atoms: MovieFitAtom[];
    unknownInsertion: boolean;
}

export function extractMovieResidueAtoms(structure: Structure, chainId: string, residueIds: string[]): MovieAtomSelection {
    if (!chainId || residueIds.length === 0) throw new Error('Select a chain and at least one residue.');
    const requested = new Set(residueIds);
    const found = new Set<string>();
    const atoms: MovieFitAtom[] = [];
    const models = new Set<object>();
    let unknownInsertion = false;
    for (const unit of structure.units) {
        if (!Unit.isAtomic(unit)) continue;
        const hierarchy = unit.model.atomicHierarchy;
        const chainIndices = resolveChainIndices(hierarchy.chains, chainId);
        const labels = new Set([...chainIndices].map(index => hierarchy.chains.label_asym_id.value(index)));
        if (labels.size > 1) throw new Error(`Chain ${chainId} is ambiguous.`);
        for (let index = 0; index < unit.elements.length; index++) {
            const atom = unit.elements[index];
            if (!chainIndices.has(unit.chainIndex[atom])) continue;
            const residue = unit.residueIndex[atom];
            const sequence = hierarchy.residues.auth_seq_id;
            if (sequence.valueKind(residue) !== Column.ValueKind.Present) continue;
            const insertion = hierarchy.residues.pdbx_PDB_ins_code;
            const ins = insertion.value(residue).trim();
            const id = residueSelectionId(sequence.value(residue), ins);
            if (!requested.has(id)) continue;
            models.add(unit.model);
            if (insertion.valueKind(residue) === Column.ValueKind.Unknown) unknownInsertion = true;
            found.add(id);
            const component = hierarchy.atoms.label_comp_id.value(atom).trim();
            const atomName = hierarchy.atoms.label_atom_id.value(atom).trim();
            atoms.push({
                residueId: id,
                component,
                atomName,
                element: hierarchy.atoms.type_symbol.value(atom).trim(),
                position: Vec3.create(unit.conformation.x(atom), unit.conformation.y(atom), unit.conformation.z(atom)),
            });
        }
    }
    if (models.size > 1) throw new Error(`Chain ${chainId} spans multiple models.`);
    const missing = [...requested].filter(id => !found.has(id));
    if (missing.length) throw new Error(`Chain ${chainId} is missing selected residues: ${missing.join(', ')}.`);
    for (const id of requested) {
        const parsed = parseResidueSelectionId(id);
        if (!parsed.authSeqId || parsed.insertionCode === '') throw new Error(`Invalid residue identifier: ${id}.`);
    }
    return { atoms, unknownInsertion };
}

export interface MovieResidueFit {
    transform: Mat4;
    matchedAtoms: number;
    referenceAtoms: number;
    movingAtoms: number;
    rmsd: number;
}

export interface MovieResiduePair {
    referenceId: string;
    movingId: string;
}

/** Mirrors the residue alignment's positional atom matching and truncation. */
export function fitSelectedMovieResidues(reference: MovieFitAtom[], moving: MovieFitAtom[]): MovieResidueFit {
    const refSelected = reference.filter(atom => atom.element !== '');
    const movSelected = moving.filter(atom => atom.element !== '');
    const count = Math.min(refSelected.length, movSelected.length);
    if (count < 3) throw new Error('At least three atoms are required on each side for a residue alignment.');
    const ref = refSelected.slice(0, count);
    const mov = movSelected.slice(0, count);
    if ([...reference, ...moving].some(atom => !atom.position.every(Number.isFinite))) {
        throw new Error('A selected atom has non-finite coordinates.');
    }
    if (!nonCollinear(ref) || !nonCollinear(mov)) {
        throw new Error('Selected atom coordinates are collinear or coincident.');
    }
    const point = (atom: MovieFitAtom) => ({ x: atom.position[0], y: atom.position[1], z: atom.position[2] });
    const fit = alignDatasetsGeneral(mov.map(point), ref.map(point), () => true);
    if (![...fit.rotmat, ...fit.centroid, ...fit.centroidReference, ...fit.alignedX, ...fit.alignedY, ...fit.alignedZ].every(Number.isFinite)) {
        throw new Error('Residue alignment produced non-finite coordinates.');
    }
    const transform = Mat4.identity();
    for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) {
        Mat4.setValue(transform, row, column, fit.rotmat[row * 3 + column]);
    }
    Mat4.setTranslation(transform, Vec3.sub(Vec3(), fit.centroidReference, Vec3.transformMat4(Vec3(), fit.centroid, transform)));
    const rmsd = Math.sqrt(ref.reduce((sum, atom, i) =>
        sum + (fit.alignedX[i] - atom.position[0]) ** 2 + (fit.alignedY[i] - atom.position[1]) ** 2
        + (fit.alignedZ[i] - atom.position[2]) ** 2, 0) / count);
    return { transform, matchedAtoms: count, referenceAtoms: reference.length, movingAtoms: moving.length, rmsd };
}

function atomKey(atom: MovieFitAtom): string {
    if ([atom.residueId, atom.component, atom.atomName].some(value =>
        !value.trim() || value === '?' || value === '.')) {
        throw new Error('A selected atom is missing its residue identifier, component, or atom name.');
    }
    if (!atom.position.every(Number.isFinite)) {
        throw new Error('A selected atom has non-finite coordinates.');
    }
    return JSON.stringify([atom.residueId, atom.component, atom.atomName]);
}

function uniqueAtoms(atoms: MovieFitAtom[], side: string): Map<string, MovieFitAtom> {
    const result = new Map<string, MovieFitAtom>();
    for (const atom of atoms) {
        const key = atomKey(atom);
        if (result.has(key)) {
            throw new Error(`${side} selection contains ambiguous atoms with the same residue and atom name.`);
        }
        result.set(key, atom);
    }
    return result;
}

function nonCollinear(atoms: MovieFitAtom[]): boolean {
    const first = atoms[0].position;
    const farthest = atoms.reduce((best, atom) =>
        Vec3.squaredDistance(first, atom.position) > Vec3.squaredDistance(first, best.position) ? atom : best);
    const axis = Vec3.sub(Vec3(), farthest.position, first);
    const lengthSq = Vec3.squaredMagnitude(axis);
    if (lengthSq < 1e-12) return false;
    return atoms.some(atom => {
        const offset = Vec3.sub(Vec3(), atom.position, first);
        return Vec3.squaredMagnitude(Vec3.cross(Vec3(), axis, offset)) / lengthSq > 1e-12;
    });
}

export function fitMovieResidues(reference: MovieFitAtom[], moving: MovieFitAtom[]): MovieResidueFit {
    const referenceByKey = uniqueAtoms(reference, 'AlignedTo');
    const movingByKey = uniqueAtoms(moving, 'Aligned');
    const pairs = [...referenceByKey.entries()].flatMap(([key, atom]) => {
        const match = movingByKey.get(key);
        return match ? [{ reference: atom, moving: match }] : [];
    });
    if (pairs.length < 3) {
        throw new Error('At least three matching atoms are required for a residue alignment.');
    }
    if (!nonCollinear(pairs.map(pair => pair.reference)) || !nonCollinear(pairs.map(pair => pair.moving))) {
        throw new Error('Matching atoms are collinear or coincident; a rigid alignment cannot be determined.');
    }
    const toPoint = (atom: MovieFitAtom) => ({
        x: atom.position[0], y: atom.position[1], z: atom.position[2],
    });
    const fit = alignDatasetsGeneral(pairs.map(pair => toPoint(pair.moving)), pairs.map(pair => toPoint(pair.reference)), () => true);
    if (![...fit.rotmat, ...fit.centroid, ...fit.centroidReference, ...fit.alignedX, ...fit.alignedY, ...fit.alignedZ].every(Number.isFinite)) {
        throw new Error('Residue alignment produced non-finite coordinates.');
    }
    const matrix = Mat4.identity();
    for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 3; column++) {
            Mat4.setValue(matrix, row, column, fit.rotmat[row * 3 + column]);
        }
    }
    const rotatedCentroid = Vec3.transformMat4(Vec3(), fit.centroid, matrix);
    Mat4.setTranslation(matrix, Vec3.sub(Vec3(), fit.centroidReference, rotatedCentroid));
    const rmsd = Math.sqrt(pairs.reduce((sum, pair, index) => {
        const p = pair.reference.position;
        return sum + (fit.alignedX[index] - p[0]) ** 2 + (fit.alignedY[index] - p[1]) ** 2 + (fit.alignedZ[index] - p[2]) ** 2;
    }, 0) / pairs.length);
    return { transform: matrix, matchedAtoms: pairs.length, referenceAtoms: reference.length, movingAtoms: moving.length, rmsd };
}

export function fitMovieResiduePairs(
    reference: MovieFitAtom[], moving: MovieFitAtom[], pairs: MovieResiduePair[],
): MovieResidueFit {
    if (!pairs.length) throw new Error('Specify at least one residue pair.');
    const referenceIds = new Set<string>();
    const movingIds = new Set<string>();
    const movingToReference = new Map<string, string>();
    for (const pair of pairs) {
        if (!pair.referenceId || !pair.movingId || referenceIds.has(pair.referenceId) || movingIds.has(pair.movingId)) {
            throw new Error('Each residue pair must contain distinct, non-empty residue identifiers on both sides.');
        }
        referenceIds.add(pair.referenceId);
        movingIds.add(pair.movingId);
        movingToReference.set(pair.movingId, pair.referenceId);
    }
    if (reference.some(atom => !referenceIds.has(atom.residueId)) || moving.some(atom => !movingIds.has(atom.residueId))
        || [...referenceIds].some(id => !reference.some(atom => atom.residueId === id))
        || [...movingIds].some(id => !moving.some(atom => atom.residueId === id))) {
        throw new Error('Residue pairs must cover exactly the selected residues on both sides.');
    }
    for (const pair of pairs) {
        const referenceComponents = new Set(reference.filter(atom => atom.residueId === pair.referenceId).map(atom => atom.component));
        const movingComponents = new Set(moving.filter(atom => atom.residueId === pair.movingId).map(atom => atom.component));
        if (referenceComponents.size !== 1 || movingComponents.size !== 1
            || [...referenceComponents][0] !== [...movingComponents][0]) {
            throw new Error(`Residue pair ${pair.referenceId} / ${pair.movingId} has different or ambiguous component identities.`);
        }
        const referenceNames = new Set(reference.filter(atom => atom.residueId === pair.referenceId).map(atom => atom.atomName));
        if (!moving.some(atom => atom.residueId === pair.movingId && referenceNames.has(atom.atomName))) {
            throw new Error(`Residue pair ${pair.referenceId} / ${pair.movingId} has no matching atom names.`);
        }
    }
    return fitMovieResidues(reference, moving.map(atom => ({
        ...atom,
        residueId: movingToReference.get(atom.residueId)!,
    })));
}

export function interpolateMovieTransform(from: Mat4, to: Mat4, t: number): Mat4 {
    const fraction = Math.max(0, Math.min(1, t));
    const rotation = Quat.slerp(Quat(), Mat4.getRotation(Quat(), from), Mat4.getRotation(Quat(), to), fraction);
    const translation = Vec3.lerp(Vec3(), Mat4.getTranslation(Vec3(), from), Mat4.getTranslation(Vec3(), to), fraction);
    return Mat4.compose(Mat4(), translation, rotation, Vec3.create(1, 1, 1));
}
