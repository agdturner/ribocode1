import { describe, expect, it } from 'vitest';
import { inferTranslationComponents } from './translationComponents';

describe('inferTranslationComponents', () => {
    it('infers tRNA, mRNA and nascent peptide components from chain labels', () => {
        const components = inferTranslationComponents(new Map([
            ['TA', 'A-site tRNA-Lys'],
            ['TM', 'messenger RNA strand 1'],
            ['NP', 'nascent peptide chain'],
            ['L1', '23S ribosomal RNA'],
        ]));
        const byId = Object.fromEntries(components.map(component => [component.id, component]));
        expect(byId['trna-chains'].chainIds).toEqual(['TA']);
        expect(byId['mrna-chain'].chainIds).toEqual(['TM']);
        expect(byId['nascent-peptide-chain'].chainIds).toEqual(['NP']);
    });

    it('returns unavailable reasons when no labelled chains are found', () => {
        const components = inferTranslationComponents(new Map([
            ['A', '23S ribosomal RNA'],
            ['B', 'uL23 ribosomal protein'],
        ]));
        for (const component of components) {
            expect(component.chainIds).toEqual([]);
            expect(component.unavailableReason).toBeTruthy();
        }
    });
});
