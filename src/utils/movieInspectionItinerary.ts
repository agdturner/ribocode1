import type { Structure } from 'molstar/lib/mol-model/structure';
import { CorrespondenceUnavailableError, extractExperimentalAnchors, matchExperimentalChainAnchors, matchExperimentalProteinSequence } from './experimentalMultiChainAlignment';

export interface InspectionVisit {
    reference?: string;
    moving?: string;
}

export interface InspectionItinerary {
    visits: InspectionVisit[];
    method: string;
}

/** Match only selected residues with independently established, unambiguous correspondence. */
export function buildInspectionItinerary(
    reference: Structure, moving: Structure, referenceChain: string, movingChain: string,
    referenceIds: string[], movingIds: string[],
): InspectionItinerary {
    if (new Set(referenceIds).size !== referenceIds.length || new Set(movingIds).size !== movingIds.length) {
        throw new Error('Inspection residue selections contain duplicates.');
    }
    if (!referenceIds.length && !movingIds.length) return { visits: [], method: 'No residues selected.' };
    if (!referenceIds.length || !movingIds.length) return {
        visits: [...referenceIds.map(reference => ({ reference })), ...movingIds.map(moving => ({ moving }))],
        method: 'Selections are present on only one side; all visits are unmatched.',
    };
    let pairs: Array<{ reference: string; moving: string }> = [];
    let method = '';
    try {
        const referenceAnchors = extractExperimentalAnchors(reference, referenceChain);
        const movingAnchors = extractExperimentalAnchors(moving, movingChain);
        const chain = { referenceChain, movingChain, reference: referenceAnchors, moving: movingAnchors };
        let matched = matchExperimentalChainAnchors(chain);
        let sequenceUnavailable = '';
        if (matched.correspondence === 'residue-key' && matched.pairs.some(pair =>
            pair.reference.unknownInsertion || pair.moving.unknownInsertion)) {
            try {
                matched = matchExperimentalProteinSequence(chain);
            } catch (error) {
                if (!(error instanceof CorrespondenceUnavailableError)) throw error;
                sequenceUnavailable = ` ${error.message} Residues with unknown insertion codes are unmatched.`;
            }
        }
        if (matched.pairs.length * 2 < matched.referenceCount || matched.pairs.length * 2 < matched.movingCount) {
            method = 'Correspondence coverage is below 50%; all visits are unmatched.';
        } else {
            pairs = matched.pairs.flatMap(pair =>
                pair.reference.residueId && pair.moving.residueId && !pair.reference.ambiguousResidueId && !pair.moving.ambiguousResidueId
                    && (matched.correspondence === 'protein-sequence'
                    || (!pair.reference.unknownInsertion && !pair.moving.unknownInsertion))
                    ? [{ reference: pair.reference.residueId, moving: pair.moving.residueId }] : []);
            method = matched.correspondence === 'protein-sequence'
                ? `Protein sequence correspondence (${((matched.sequenceIdentity ?? 0) * 100).toFixed(1)}% identity).`
                : `Residue-key correspondence.${sequenceUnavailable}`;
        }
    } catch (error) {
        if (!(error instanceof CorrespondenceUnavailableError)) throw error;
        method = `Correspondence unavailable: ${error.message} All visits are unmatched.`;
    }
    const movingSet = new Set(movingIds);
    const matchedMoving = new Set<string>();
    const referenceCounts = new Map<string, number>();
    const movingCounts = new Map<string, number>();
    for (const pair of pairs) {
        referenceCounts.set(pair.reference, (referenceCounts.get(pair.reference) ?? 0) + 1);
        movingCounts.set(pair.moving, (movingCounts.get(pair.moving) ?? 0) + 1);
    }
    const byReference = new Map(pairs.filter(pair =>
        referenceCounts.get(pair.reference) === 1 && movingCounts.get(pair.moving) === 1)
        .map(pair => [pair.reference, pair.moving]));
    const visits: InspectionVisit[] = referenceIds.map(id => {
        const candidate = byReference.get(id);
        if (candidate && movingSet.has(candidate) && !matchedMoving.has(candidate)) {
            matchedMoving.add(candidate);
            return { reference: id, moving: candidate };
        }
        return { reference: id };
    });
    for (const id of movingIds) if (!matchedMoving.has(id)) visits.push({ moving: id });
    return { visits, method };
}
