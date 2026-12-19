export type StructurePlaceId =
    | 'polypeptide-exit-tunnel'
    | 'trna-path'
    | 'a-site'
    | 'p-site'
    | 'e-site';

export interface StructurePlaceDefinition {
    id: StructurePlaceId;
    label: string;
    description: string;
    chainIds: string[];
    strategy: 'label-heuristic' | 'reference-alignment' | 'landmark-proximity';
    confidence: 'high' | 'medium' | 'low' | 'unavailable';
    evidence: string[];
    unavailableReason?: string;
}

type SubunitMap = Map<string, Set<string>>;

const PLACE_DESCRIPTIONS: Record<StructurePlaceId, string> = {
    'polypeptide-exit-tunnel': 'Large-subunit tunnel where the nascent polypeptide exits the ribosome.',
    'trna-path': 'Combined tRNA path through the ribosome (A, P and E positions where available).',
    'a-site': 'Aminoacyl/arrival site where incoming tRNA carrying the next amino acid binds.',
    'p-site': 'Peptidyl/docking site where the growing polypeptide chain is held for peptide-bond formation.',
    'e-site': 'Translocation/exit site where deacylated tRNA is held briefly before leaving.',
};

const uniqueSorted = (chainIds: Iterable<string>): string[] =>
    Array.from(new Set(Array.from(chainIds).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

const normalized = (text: string): string => String(text ?? '').toLowerCase();

function isRibosomeLike(chainLabels: Map<string, string>, subunitToChainIds: SubunitMap): boolean {
    const large = subunitToChainIds.get('Large')?.size ?? 0;
    const small = subunitToChainIds.get('Small')?.size ?? 0;
    if (large > 0 && small > 0) return true;
    return Array.from(chainLabels.values()).some(label => /\bribosom|rrna|ribosomal rna\b/i.test(label));
}

function collectTrnaChains(chainLabels: Map<string, string>): string[] {
    const chains: string[] = [];
    for (const [chainId, label] of chainLabels.entries()) {
        const text = normalized(label);
        if (/\btrna\b|\btransfer rna\b/.test(text)) chains.push(chainId);
    }
    return uniqueSorted(chains);
}

function collectExitTunnelChains(chainLabels: Map<string, string>, subunitToChainIds: SubunitMap): string[] {
    const largeChains = subunitToChainIds.get('Large') ?? new Set<string>();
    const chains: string[] = [];
    for (const chainId of largeChains) {
        const text = normalized(chainLabels.get(chainId) ?? '');
        if (
            /\bpolypeptide exit tunnel\b/.test(text)
            || /\b(?:u|e|b|m)?l(?:4|17|22|23|24|29|31|39)\b/.test(text)
            || /\b(?:23s|25s|28s|5\.8s|5s)\b.*\b(?:rrna|ribosomal rna)\b/.test(text)
            || /\b(?:large subunit|lsu)\s+ribosomal\s+rna\b/.test(text)
        ) {
            chains.push(chainId);
        }
    }
    return uniqueSorted(chains);
}

function collectSiteSpecificTrnaChains(trnaChains: string[], chainLabels: Map<string, string>) {
    const matchers: Record<'a-site' | 'p-site' | 'e-site', RegExp> = {
        'a-site': /\ba[-\s]?site\b|\baminoacyl\b|\barrival\b/,
        'p-site': /\bp[-\s]?site\b|\bpeptidyl\b|\bdocking\b/,
        'e-site': /\be[-\s]?site\b|\bdeacylated\b|\btranslocation\b|\bexit\b/,
    };
    const result: Record<'a-site' | 'p-site' | 'e-site', string[]> = {
        'a-site': [],
        'p-site': [],
        'e-site': [],
    };
    for (const chainId of trnaChains) {
        const text = normalized(chainLabels.get(chainId) ?? '');
        for (const id of Object.keys(matchers) as Array<'a-site' | 'p-site' | 'e-site'>) {
            if (matchers[id].test(text)) result[id].push(chainId);
        }
    }
    return {
        aSite: uniqueSorted(result['a-site']),
        pSite: uniqueSorted(result['p-site']),
        eSite: uniqueSorted(result['e-site']),
    };
}

function getHeuristicConfidence(
    placeId: StructurePlaceId,
    chainIds: string[]
): StructurePlaceDefinition['confidence'] {
    if (chainIds.length === 0) return 'unavailable';
    if (placeId === 'trna-path') return chainIds.length >= 2 ? 'medium' : 'low';
    if (placeId === 'polypeptide-exit-tunnel') return chainIds.length >= 2 ? 'medium' : 'low';
    return 'medium';
}

export function inferRibosomePlaces(
    chainLabels: Map<string, string>,
    subunitToChainIds: SubunitMap
): StructurePlaceDefinition[] {
    if (!isRibosomeLike(chainLabels, subunitToChainIds)) return [];

    const trnaChains = collectTrnaChains(chainLabels);
    const tunnelChains = collectExitTunnelChains(chainLabels, subunitToChainIds);
    const { aSite, pSite, eSite } = collectSiteSpecificTrnaChains(trnaChains, chainLabels);

    const trnaPath = uniqueSorted([...trnaChains, ...aSite, ...pSite, ...eSite]);
    const unknownSites = trnaChains.length > 0 && aSite.length === 0 && pSite.length === 0 && eSite.length === 0
        ? 'tRNA chains found, but A/P/E labels are missing in this structure.'
        : undefined;
    const tunnelEvidence = tunnelChains.length > 0
        ? [`Matched large-subunit marker chains: ${tunnelChains.join(', ')}`]
        : ['No large-subunit exit-tunnel markers matched the current labels.'];
    const trnaPathEvidence = trnaPath.length > 0
        ? [`Matched tRNA-labelled chains: ${trnaPath.join(', ')}`]
        : ['No tRNA-labelled chains were found in current chain labels.'];
    const aSiteEvidence = aSite.length > 0
        ? [`Matched A-site label cues on chains: ${aSite.join(', ')}`]
        : ['No A-site tRNA label cues were found.'];
    const pSiteEvidence = pSite.length > 0
        ? [`Matched P-site label cues on chains: ${pSite.join(', ')}`]
        : ['No P-site tRNA label cues were found.'];
    const eSiteEvidence = eSite.length > 0
        ? [`Matched E-site label cues on chains: ${eSite.join(', ')}`]
        : ['No E-site tRNA label cues were found.'];

    const places: StructurePlaceDefinition[] = [
        {
            id: 'polypeptide-exit-tunnel',
            label: 'Polypeptide exit tunnel',
            description: PLACE_DESCRIPTIONS['polypeptide-exit-tunnel'],
            chainIds: tunnelChains,
            strategy: 'label-heuristic',
            confidence: getHeuristicConfidence('polypeptide-exit-tunnel', tunnelChains),
            evidence: tunnelEvidence,
            unavailableReason: tunnelChains.length === 0
                ? 'No exit-tunnel marker chains were inferred for this structure.'
                : undefined,
        },
        {
            id: 'trna-path',
            label: 'tRNA path',
            description: PLACE_DESCRIPTIONS['trna-path'],
            chainIds: trnaPath,
            strategy: 'label-heuristic',
            confidence: getHeuristicConfidence('trna-path', trnaPath),
            evidence: trnaPathEvidence,
            unavailableReason: trnaPath.length === 0
                ? 'No tRNA chains were inferred for this structure.'
                : undefined,
        },
        {
            id: 'a-site',
            label: 'A site',
            description: PLACE_DESCRIPTIONS['a-site'],
            chainIds: aSite,
            strategy: 'label-heuristic',
            confidence: getHeuristicConfidence('a-site', aSite),
            evidence: aSiteEvidence,
            unavailableReason: aSite.length === 0 ? (unknownSites ?? 'A-site tRNA was not identified in this structure.') : undefined,
        },
        {
            id: 'p-site',
            label: 'P site',
            description: PLACE_DESCRIPTIONS['p-site'],
            chainIds: pSite,
            strategy: 'label-heuristic',
            confidence: getHeuristicConfidence('p-site', pSite),
            evidence: pSiteEvidence,
            unavailableReason: pSite.length === 0 ? (unknownSites ?? 'P-site tRNA was not identified in this structure.') : undefined,
        },
        {
            id: 'e-site',
            label: 'E site',
            description: PLACE_DESCRIPTIONS['e-site'],
            chainIds: eSite,
            strategy: 'label-heuristic',
            confidence: getHeuristicConfidence('e-site', eSite),
            evidence: eSiteEvidence,
            unavailableReason: eSite.length === 0 ? (unknownSites ?? 'E-site tRNA was not identified in this structure.') : undefined,
        },
    ];

    return places;
}
