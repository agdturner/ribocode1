export type TranslationComponentId =
    | 'trna-chains'
    | 'mrna-chain'
    | 'nascent-peptide-chain';

export interface TranslationComponentDefinition {
    id: TranslationComponentId;
    label: string;
    description: string;
    chainIds: string[];
    unavailableReason?: string;
}

const uniqueSorted = (chainIds: Iterable<string>): string[] =>
    Array.from(new Set(Array.from(chainIds).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

function collectChains(chainLabels: Map<string, string>, matcher: RegExp): string[] {
    const matches: string[] = [];
    for (const [chainId, label] of chainLabels.entries()) {
        if (matcher.test(String(label ?? '').toLowerCase())) matches.push(chainId);
    }
    return uniqueSorted(matches);
}

export function inferTranslationComponents(
    chainLabels: Map<string, string>
): TranslationComponentDefinition[] {
    const trnaChains = collectChains(chainLabels, /\btrna\b|\btransfer rna\b/);
    const mrnaChains = collectChains(chainLabels, /\bmrna\b|\bmessenger rna\b/);
    const nascentPeptideChains = collectChains(chainLabels, /\bnascent\b.*\bpeptide\b|\bgrowing polypeptide\b|\bpeptidyl[-\s]?trna\b/);

    return [
        {
            id: 'trna-chains',
            label: 'tRNA chains',
            description: 'Transfer RNA chains bound in the ribosome (A/P/E or hybrid states where labelled).',
            chainIds: trnaChains,
            unavailableReason: trnaChains.length === 0 ? 'No tRNA-labelled chains were found in current chain labels.' : undefined,
        },
        {
            id: 'mrna-chain',
            label: 'mRNA chain',
            description: 'Messenger RNA chain passing through the decoding channel.',
            chainIds: mrnaChains,
            unavailableReason: mrnaChains.length === 0 ? 'No mRNA-labelled chain was found in current chain labels.' : undefined,
        },
        {
            id: 'nascent-peptide-chain',
            label: 'Nascent peptide chain',
            description: 'Growing peptide/polypeptide chain, when captured in the structure labels.',
            chainIds: nascentPeptideChains,
            unavailableReason: nascentPeptideChains.length === 0 ? 'No nascent-peptide-labelled chain was found in current chain labels.' : undefined,
        },
    ];
}
