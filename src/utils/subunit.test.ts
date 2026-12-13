import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CIF } from 'molstar/lib/mol-io/reader/cif';
import { Structure } from 'molstar/lib/mol-model/structure';
import { trajectoryFromMmCIF } from 'molstar/lib/mol-model-formats/structure/mmcif';
import { getSubunitToChainIds, restoreSubunitOverrides, serializeSubunitOverrides } from './subunit';
import { logTestDiagnostic } from './testDiagnostics';

async function loadStructure(file: string) {
    return parseStructure(readFileSync(file, 'utf8'));
}

async function parseStructure(text: string) {
    const parsed = await CIF.parseText(text).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromMmCIF(parsed.result.blocks[0]).run();
    return Structure.ofModel(trajectory.representative);
}

describe('subunit inference from real mmCIF metadata', () => {
    for (const file of ['9HES.cif', '9H3G.cif', '9EHO.cif', '9SPJ.cif']) {
        it.skipIf(!existsSync(`data/input/${file}`))(
            `classifies explicitly annotated subunit proteins in optional ${file}`, async () => {
            const result = getSubunitToChainIds(await loadStructure(`data/input/${file}`));
            const large = result.evidence.find(row => /^Large ribosomal subunit protein uL\d/i.test(row.description));
            const small = result.evidence.find(row => /^Small ribosomal subunit protein [ue]?S\d/i.test(row.description) && row.inferred === 'Small');
            expect(large, `${file} should contain an explicit large subunit annotation`).toMatchObject({ inferred: 'Large' });
            expect(small, `${file} should contain a small subunit annotation`).toMatchObject({ inferred: 'Small' });
            const l41 = result.evidence.filter(row => /(?:ribosomal protein\s+(?:e)?l41\b|ribosomal subunit protein\s+(?:e)?l41(?!\d))/i.test(row.description));
            for (const row of l41) expect(row).toMatchObject({ inferred: 'Other', reason: expect.stringContaining('exception') });
            if (file === '9SPJ.cif') {
                expect(result.evidence.find(row => row.description === 'Small ribosomal subunit protein eS32'))
                    .toMatchObject({ inferred: 'Other', reason: expect.stringContaining('common name:') });
            }
            logTestDiagnostic(`[Optional classification ${file}] ${JSON.stringify(result.confidence.metrics)}\n`);
            }, 120000,
        );
    }

    it.each(['6XU6.cif', '6xu8.cif'])('classifies annotated chains in %s without guessing chain prefixes', async file => {
        const structure = await loadStructure(`data/input/${file}`);
        const result = getSubunitToChainIds(structure);
        const chain = (id: string) => result.evidence.find(row => row.chainId === id);
        expect(chain('A5')).toMatchObject({ assignment: 'Large', description: '28S ribosomal RNA' });
        expect(chain('B2')).toMatchObject({ assignment: 'Small', description: '18S ribosomal RNA' });
        expect(chain('A7')).toMatchObject({ assignment: 'Large', description: '5S ribosomal RNA' });
        expect(chain('A8')).toMatchObject({ assignment: 'Large', description: '5.8S ribosomal RNA' });
        expect(chain('AP')).toMatchObject({ assignment: 'Other', description: 'GEO07301p1' });
        expect(chain('Ag')).toMatchObject({ assignment: 'Other' });
        expect(chain('A9')).toMatchObject({ assignment: 'Other', description: '2S ribosomal RNA' });
        expect(result.subunitToChainIds.get('Other')?.has('B2')).toBe(false);
    }, 120000);

    it('recognises 4UG0 rRNAs from metadata rather than L/S chain prefixes', async () => {
        const result = getSubunitToChainIds(await loadStructure('data/input/4ug0.cif'));
        for (const id of ['L5', 'L7', 'L8']) expect(result.subunitToChainIds.get('Large')?.has(id)).toBe(true);
        expect(result.subunitToChainIds.get('Small')?.has('S2')).toBe(true);
        expect(result.evidence.find(row => row.chainId === 'Sg')).toMatchObject({ assignment: 'Other' });
    }, 120000);

    it('applies and removes overrides without changing inferred evidence', async () => {
        const structure = await loadStructure('data/input/6XU6.cif');
        const result = getSubunitToChainIds(structure, { overrides: { B2: 'Large', AP: 'Small' } });
        expect(result.evidence.find(row => row.chainId === 'B2')).toMatchObject({ inferred: 'Small', assignment: 'Large', overridden: true });
        expect(result.subunitToChainIds.get('Large')?.has('B2')).toBe(true);
        expect(result.subunitToChainIds.get('Small')?.has('B2')).toBe(false);
        expect(getSubunitToChainIds(structure).evidence.find(row => row.chainId === 'B2')).toMatchObject({ assignment: 'Small', overridden: false });
    }, 120000);

    it('uses family evidence, detects conflicts and treats L41 as unresolved', async () => {
        const structure = await loadStructure('data/input/6XU6.cif');
        const chainToUniprot = new Map([['AP', 'P12345'], ['A5', 'P12345'], ['AA', 'P67890']]);
        const rpNameLookup = new Map([['P12345', 'eS1'], ['P67890', 'eL41']]);
        const result = getSubunitToChainIds(structure, { chainToUniprot, rpNameLookup });
        expect(result.evidence.find(row => row.chainId === 'AP')).toMatchObject({ assignment: 'Small', reason: expect.stringContaining('eS1') });
        expect(result.evidence.find(row => row.chainId === 'A5')).toMatchObject({ assignment: 'Other', reason: expect.stringContaining('Conflicting') });
        expect(result.evidence.find(row => row.chainId === 'AA')).toMatchObject({ assignment: 'Other', reason: expect.stringContaining('exception') });
    }, 120000);
});

it('keeps ambiguous mitochondrial-sized RNA, factors and arbitrary chain prefixes unassigned', async () => {
    const descriptions = [
        ['A', '16S ribosomal RNA'],
        ['S', '12S ribosomal RNA'],
        ['L', 'ribosome assembly factor binding 60S subunit'],
        ['C', '23S ribosomal RNA'],
        ['X', '50S ribosomal protein L2'],
        ['Y', '30S ribosomal protein S3'],
        ['P', 'Large ribosomal subunit protein uL22z'],
        ['Q', 'Small ribosomal subunit protein eS32 eS32z/eS32y'],
        ['R', 'Large ribosomal subunit protein eL41'],
        ['T', 'Small ribosomal subunit protein uL22'],
        ['U', 'ribosome assembly factor binding large ribosomal subunit protein uL22'],
        ['V', 'Large ribosomal subunit protein RACK1'],
        ['W', 'Large ribosomal subunit protein eL410'],
        ['Z', 'Small ribosomal subunit protein eL41z'],
        ['J', '60S ribosomal protein L41,Large ribosomal subunit protein eL41'],
        ['K', 'Small ribosomal subunit protein eS32'],
        ['M', 'Large ribosomal subunit protein uL22'],
        ['N', 'uncharacterized protein'],
        ['O', 'Large ribosomal subunit protein uL4 C-terminal domain-containing protein'],
    ];
    const cif = `data_test
loop_
_entity.id
_entity.type
_entity.pdbx_description
${descriptions.map(([_, description], i) => `${i + 1} polymer '${description}'`).join('\n')}
loop_
_entity_name_com.entity_id
_entity_name_com.name
${descriptions.findIndex(([id]) => id === 'K') + 1} 'Large ribosomal subunit protein eL41'
${descriptions.findIndex(([id]) => id === 'M') + 1} '40S ribosomal protein S3'
${descriptions.findIndex(([id]) => id === 'N') + 1} '40S ribosomal protein S3'
loop_
_entity_poly.entity_id
_entity_poly.type
${descriptions.map((_, i) => `${i + 1} 'polypeptide(L)'`).join('\n')}
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.label_alt_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_entity_id
_atom_site.label_seq_id
_atom_site.pdbx_PDB_ins_code
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.occupancy
_atom_site.B_iso_or_equiv
_atom_site.auth_seq_id
_atom_site.auth_asym_id
_atom_site.pdbx_PDB_model_num
${descriptions.map(([id], i) => `ATOM ${i + 1} C CA . GLY ${id} ${i + 1} 1 ? ${i} 0 0 1 10 1 ${id} 1`).join('\n')}
`;
    const structure = await parseStructure(cif);
    const result = getSubunitToChainIds(structure);
    for (const id of ['A', 'S', 'L', 'R', 'T', 'U', 'V', 'Z', 'J', 'K', 'M', 'N', 'O']) expect(result.subunitToChainIds.get('Other')?.has(id), id).toBe(true);
    for (const id of ['C', 'X', 'P', 'W']) expect(result.subunitToChainIds.get('Large')?.has(id), id).toBe(true);
    for (const id of ['Y', 'Q']) expect(result.subunitToChainIds.get('Small')?.has(id), id).toBe(true);
    expect(result.evidence.find(row => row.chainId === 'T')?.reason).toContain('Conflicting');
    expect(result.evidence.find(row => row.chainId === 'R')?.reason).toContain('exception');
    expect(result.evidence.find(row => row.chainId === 'K')?.reason).toContain('exception');
    expect(result.evidence.find(row => row.chainId === 'K')?.reason).toContain('common name:');
    expect(result.evidence.find(row => row.chainId === 'M')?.reason).toContain('Conflicting');
    const withFamily = getSubunitToChainIds(structure, {
        chainToUniprot: new Map([['N', 'P12345']]),
        rpNameLookup: new Map([['P12345', 'eL2']]),
    });
    expect(withFamily.evidence.find(row => row.chainId === 'N')).toMatchObject({
        inferred: 'Other', reason: expect.stringContaining('Conflicting'),
    });
});

it('round trips and validates override state', () => {
    const saved = serializeSubunitOverrides({ A5: 'Other', B2: 'Small' });
    expect(restoreSubunitOverrides(saved)).toEqual({ A5: 'Other', B2: 'Small' });
    expect(restoreSubunitOverrides(undefined)).toEqual({});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
        expect(restoreSubunitOverrides([{ chainId: 'A', assignment: 'All' }, null])).toEqual({});
        expect(warn).toHaveBeenCalledTimes(2);
    } finally { warn.mockRestore(); }
});
