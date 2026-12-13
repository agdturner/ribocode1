# Alignment Development Reference

## Re-alignment implementation

Chain-based re-alignment now uses a staged approach in `src/App.tsx`.

### Two-Layer Alignment Model (Important)

Ribocode intentionally uses two related but distinct alignment layers:

- Geometry/frame alignment (coordinate-space):
  - Applied during load/parse to place structures into a comparable coordinate frame.
  - This keeps structural operations (selection loci, clipping behavior, fit computations, and session transform restore) numerically consistent across both viewers.
- View alignment (camera-space):
  - Applied after user-triggered realign actions so both viewers present the same viewpoint.
  - This is a UI consistency rule and is independent of whether the fitted atom coordinates are already correct.

Why we keep both layers:

- Geometry-only alignment can still look "wrong" to users if viewer cameras drift apart after sequential actions.
- Camera-only alignment makes visual parity easy, but can leave structures in different coordinate frames and complicate downstream structural logic.
- The current design keeps coordinate normalization for robust structural behavior, then enforces camera parity after realign actions for perceptual consistency.

Practical contract for contributors:

- Any action that changes `Aligned` structure transforms (chain/subunit/residue realign; in-place or reload fallback) should explicitly restore viewer camera parity.
- In current implementation this is done by copying camera A -> B after successful realign apply.
- If this contract is changed in future, update both this guide and regression tests together.

- Preferred path (in-place):
  - Fit is computed using `alignDatasetUsingChains` from the customized Mol* ribocode geometry utilities.
  - A rigid transform matrix is built from the fitted rotation and derived translation.
  - The transform is applied to existing aligned structures using `StateTransforms.Model.TransformStructureConformation`.
  - Applied in-place chain pairs are tracked and deduplicated so the same `(from, to)` pair is not transformed repeatedly.
- Fallback path (reload-based):
  - If in-place transform cannot be applied, the app falls back to the existing `ReAligned` loading flow using alignment data.
- Post-realign camera behavior:
  - After chain re-alignment is applied, the `Aligned` viewer camera is matched to the `AlignedTo` viewer camera (zoom, pan target, and orientation) to keep both viewers in the same viewpoint.
- Alignment-data transform behavior:
  - Mol* trajectory alignment application now uses full `rotation + translation` when `rotMat`, `centroid`, and `centroidReference` are available.
  - Equal-count fit mapping is normalized so `centroid` is the moving-set centroid and `centroidReference` is the reference-set centroid, matching the transform convention `R * (p - centroid) + centroidReference`.
- Diagnostics:
  - Re-alignment logs include chain atom summaries, atom selector mode, selected atom counts, pair count, and RMSD.
- Feature flag:
  - In-place path can be controlled via `ENABLE_IN_PLACE_CHAIN_REALIGN` in `src/App.tsx`.
- Sync behavior note:
  - Camera sync propagation is source-directed from the current `activeViewer` only.
  - Sync applies source camera deltas (pan/rotation/zoom) to the target viewer, preserving the target viewer's local frame instead of replacing it with the source camera frame.
  - Zoom propagation combines radius scaling and source camera-distance scaling (`|position-target|`) so wheel/dolly zoom is propagated even when radius does not change.
  - `activeViewer` switches based on pointer presence/interactions in a viewer (`pointerenter`, `pointermove`, `wheel`, `pointerdown`), so a click is not required to change sync source.
  - Viewer activation listeners are attached natively on the Mol* container in capture mode (`MolstarContainer`) for reliable detection across nested Mol* UI roots.
  - Unchanged source snapshots are ignored to avoid no-op camera churn.
  - A lightweight animation-frame poll loop keeps sync responsive during pan/zoom/rotation interactions where camera events may be sparse.
  - Poll frequency is configurable via `VITE_SYNC_POLL_INTERVAL_MS` (default `20`, clamped to `5..100`) in `.env`/`.env.production`.
- Utility helpers:
  - Re-align pair-key and dedupe helpers are implemented in `src/utils/realignment.ts` (`makeRealignPairKey`, `hasRealignPair`, `addRealignPair`).

### Cache and State Hygiene

Alignment regressions can be obscured by stale state from prior loads if either browser caches or in-memory transform caches are reused between scenarios.

Current policy:

- Do not force a full browser cache flush on every normal app initialization.
- Do clear internal alignment caches when loading a new dataset pair (AlignedTo or Aligned) so each load starts from a fresh transform baseline.
- Do provide explicit diagnostics/test hooks for manual and automated cache resets.
- Provide a user-facing troubleshooting reset (`Session > Reset Local Caches`) so reporters can quickly verify whether issues persist after a clean local state reset.

Why we do not hard-flush all browser caches at startup:

- It can degrade performance by defeating normal browser and service-worker caching.
- It can interfere with offline/PWA behavior.
- It can unexpectedly remove persisted local state users may rely on.
- It does not target the main source of alignment confusion (in-memory transform carryover), so it is broader than necessary.

Recommended practice for debugging and regression tests:

- In E2E setup, perform a hard browser-state reset when validating initial-load parity scenarios:
  - clear `localStorage` and `sessionStorage`
  - clear IndexedDB databases
  - unregister service workers
  - clear Cache Storage
- Also clear app-internal alignment caches before taking diagnostics snapshots.

Reference regression test:

- `e2e/initial-load-transform-stability.e2e.spec.ts` validates that a hard cache flush + fresh load yields stable initial aligned transforms across repeated runs.

## Initial alignment investigations and implementation

### Offline subunit-shape investigation

The diagnostic in `src/utils/subunitOrientationDiagnostic.test.ts` compares a
coarse shape orientation with the existing file-order phosphorus fit and the
experimental RNA sequence-anchor fit. It does not change loading, rendering or
session behaviour.

#### Dataset inventory

The table records local files used by this investigation, not a recommendation
to commit additional CIFs. Digests identify the tested bytes; PDB updates can
change them. Required files are already tracked and used in automated tests.
Optional local files are not tracked; their diagnostic tests explicitly skip
when absent. Download links are provided for reproducibility, not a guarantee
that a future revision has the same digest. Respect the source data's terms.

| File and source | Use | Availability | SHA-256 |
| --- | --- | --- | --- |
| [6XU6.cif](https://files.rcsb.org/download/6XU6.cif) | Stable reference and viewer diagnostic | Required, tracked | `36234907bd6f91775f69a7e42d6c5034f5096a1fc283366432b72ac3ac82e2ff` |
| [6xu8.cif](https://files.rcsb.org/download/6XU8.cif) | Related comparison and viewer diagnostic | Required, tracked | `6f5dab5a97a45087150fcbc3b1298e846461ff11579a49fff3505fbadb607002` |
| [4ug0.cif](https://files.rcsb.org/download/4UG0.cif) | Cross-species comparison | Required, tracked | `78542912ef106c4d4e21f4e1d183dafb2da37c71424f952cbb7d16e05a277dcb` |
| [7WTT.cif](https://files.rcsb.org/download/7WTT.cif) | Human pre-40S reference | Required, tracked | `3bd5cdf7874bd488291363379521f9b2ddf68ca13bfc5891fe3b1e1bb644239f` |
| [7WTZ.cif](https://files.rcsb.org/download/7WTZ.cif) | Human pre-40S comparison | Required, tracked | `a7d073e6be398e3f87bba3b4469efa7d02e1458eb46f3dcc0e86e88dccd51064` |
| [AF-Q13895-F1-model_v6.cif](https://alphafold.ebi.ac.uk/entry/Q13895) | Predicted Bystin, protein-only negative example | Required, tracked | `fe426c25a7ed58e5a5772ef1c3cce8b19ebcd3e09046a525d5ab0ae17016a773` |
| [9HES.cif](https://files.rcsb.org/download/9HES.cif) | Arabidopsis reference | Optional, local | `17869bd8f4ed79289c020f1287a94427befe2c9d46d5e6baccd3e610013122ba` |
| [9H3G.cif](https://files.rcsb.org/download/9H3G.cif) | Related Arabidopsis comparison | Optional, local | `95c34c49f6940ca231bc53af68278f6ee388ef784cdaa1be2e94a38f030a7977` |
| [9EHO.cif](https://files.rcsb.org/download/9EHO.cif) | Octopus cross-species comparison | Optional, local | `86ccff505fd2e22f1c1b12302e2dbd4690a706d5ec1469afc2859b8b4f8c8536` |
| [9SPJ.cif](https://files.rcsb.org/download/9SPJ.cif) | Candida cross-species comparison | Optional, local | `920eb7120915416b4daf08569fe1d1ec059188278e1879407a9d9b3cdcf99246` |
| [9YGM.cif](https://files.rcsb.org/download/9YGM.cif) | Babesia cross-species comparison | Optional, local | `5ce33003e940f94e0fcdc6def742bc6b1975b49d5682aebb9c8bc5c8119d0fcc` |
| [9H6I.cif](https://files.rcsb.org/download/9H6I.cif) | Previously held-out Arabidopsis evaluation against 9HES | Tracked; comparison requires optional 9HES | `bb5db3ff9d1bf139db220d22863b45f69ca523596a90bf403372b1040fefd61c` |

These are classifications of test usage in this investigation. 9H6I was
already tracked and was held out until the directed-landmark evaluation below;
it is no longer an untouched holdout.

#### Initial-load camera and projection diagnostic

`e2e/initial-alignment-coordinate-diagnostic.e2e.spec.ts` observes the
6XU6/6xu8 pair after initial loading. It compares
the same loaded structure in both viewers, camera forward and up directions,
and the major axis of all atomic coordinates orthogonally projected onto
each camera's viewing plane. Using the same camera for both structures
isolates a coordinate-dependent difference in this projection; projecting
the same moving structure with each camera isolates the camera-dependent
difference. It also checks synthetic perpendicular and circular projections.

In a historical forced-WebGL comparison, the previous default load had identical coordinates across
viewers, camera forward/up dot products of 1, an 11.61-degree difference
between projected structure axes in the same camera, and zero difference
for the moving structure between cameras. The then opt-in RNA fit gave the same
camera and viewer parity and a 0.24-degree projected-axis difference.
The existing CU author-number proxy was 107.96 Å for default and 6.13 Å
for the RNA fit. Those pairs are not independent validated correspondence.

A projected PCA axis has **no direction**: a 180-degree flip can have the
same axis. It also becomes unstable for nearly circular projections and
does not model perspective or establish molecular correspondence. Thus the
axis result cannot by itself diagnose a flip or certify a fit. The browser
test now exercises the RNA-based default; shape remains an offline
prototype and has not been applied in the viewer.

#### Directed landmark evaluation

The offline diagnostic also compares two directed vectors after each fit:
the centroid of matched LSU rRNA P atoms to the centroid of matched 18S P
atoms, and the centroid of the first quarter to the last quarter of the
matched 18S P atoms in observed, sequence-aligned order. It reports angles
from 0 to 180 degrees and both vector lengths; translation does not affect
these angles. Each endpoint needs at least four points and a nonzero vector;
missing or degenerate directions are explicitly unavailable. These are
numerical prerequisites, not confidence or completeness thresholds.

The RNA chains are identified explicitly and identical observed bases paired
by global sequence alignment. File atom order is assumed to follow the RNA
chain: the end-quarter direction is not a validated structural landmark.
P atoms are not shape-fit inputs, but describe the same molecules as the C4'
shape points and RNA-anchor fit, and the large-to-small direction resembles
the direction used to construct the shape fit. Thus these are not fully
independent biological evidence. A direction can agree despite a poor local
fit, and two directions cannot establish a correct alignment.

The synthetic checks measure 180 degrees for a half-turn, including a turn
around the subunit axis where that axis itself remains unchanged. They also
exercise missing and degenerate landmarks. For the real 7WTT/7WTZ partial
pair, the large-to-small direction is unavailable; the 18S direction is
measurable (2.28 degrees for the file-order fit). This does not imply the
partial structures are complete or the overall fit is good.
For the synthetic swapped-assignment perturbation of 6xu8's shape clouds,
the resulting fit gives a 177.82-degree large-to-small landmark mismatch.
That check uses the complete structures' P atoms for evaluation, even though
the fit input clouds were altered; it does not simulate missing P data.

| Pair | File-order large-to-small / 18S (degrees) | Shape large-to-small / 18S (degrees) | RNA large-to-small / 18S (degrees) |
| --- | ---: | ---: | ---: |
| 6XU6/6xu8 | 164.91 / 97.91 | 0.69 / 2.89 | 0.09 / 0.16 |
| 4ug0/6xu8 | 4.31 / 6.68 | 1.02 / 2.84 | Declined |
| 6XU6/9EHO | 164.43 / 105.78 | 2.19 / 4.81 | Declined |
| 6XU6/9SPJ | 152.89 / 124.41 | 2.54 / 6.58 | Declined |
| 6XU6/9YGM | 162.66 / 141.26 | 4.06 / 3.33 | Declined |
| 9HES/9H6I, previously held out | 3.89 / 7.07 | 0.02 / 0.10 | Declined |

9H6I was evaluated after implementing the same measurement on the development
examples, without changing its thresholds or fitting algorithm for this
result. Its comparison uses 1,529 matched 18S and 3,024 matched LSU P atoms.
The file-order P RMSDs are 9.43 / 8.48 Å, and shape RMSDs are 0.31 / 0.28 Å;
the RNA experiment declined an ambiguous or non-reciprocal chain match.
The shape screen calls it a candidate for review, not an accepted fit.
These closely related Arabidopsis structures are not an independent sample
of molecular diversity; 9HES was already used during development. This
observation does not validate the screen or establish a production threshold.

The offline shape diagnostic infers subunit membership from entity descriptions (without
UniProt lookups or overrides), extracts C4' and carbon-alpha coordinates, and
uses the large-to-small centroid direction plus the large-cloud principal axis
to generate 24 rotations around that direction. It chooses the rotation with
the smallest symmetric nearest-neighbour shape score, giving each subunit equal
weight. Each side is sampled to at most 400 points per subunit. A minimum of 50
points in each subunit is an **experimental numerical precondition**, not a
validated completeness or safety criterion.

For `6XU6.cif` as reference and `6xu8.cif` as moving, the following are RMS
distances in Angstrom using uniquely shared author chain, residue, component,
atom and alternate-location identifiers. Phosphorus atoms are excluded from
the shape calculation; C-alpha atoms contribute to it, so protein evaluation
is not fully independent. These fixture-specific identifiers are not a general
biological matching strategy.

| Method | Shared P RMSD | Shared C-alpha RMSD |
| --- | ---: | ---: |
| File-order P fit | 156.61 | 177.53 |
| Subunit shape | 4.29 | 4.12 |
| RNA sequence-anchor experiment | 2.52 | 2.14 |

These results are promising for this pair, not evidence of general reliability.
The following perturbations alter the moving **shape clouds only**; evaluation
still uses the full pair of structures:

| 6xu8 shape-cloud perturbation | Shape score | Shared P RMSD | Shared C-alpha RMSD |
| --- | ---: | ---: | ---: |
| None | 10.67 | 4.29 | 4.12 |
| First 25% of large cloud retained | 14.94 | 14.73 | 14.71 |
| Remove 28S chain A5 from large cloud | 11.21 | 7.17 | 7.26 |
| Remove 18S chain B2 from small cloud | 11.02 | 6.50 | 6.69 |
| Swap large and small assignments | 19.44 | 160.92 | 175.62 |

Both point-count checks pass even for the swapped assignments, demonstrating
that these numerical preconditions are not a safe acceptance criterion. A
synthetic rotationally symmetric pair also produces indistinguishable scores
for different orientations while the prototype still returns a fit.
Reversing atom order did not change the fitted transform in this example;
a 37-degree input rotation and a separate axis permutation with translation
preserved its measured fit. Neither establishes general robustness.

#### Human pre-40S and protein-only examples

The tracked `7WTT.cif` and `7WTZ.cif` describe different human pre-40S states,
not complete ribosomes. Description-only inference finds no large-subunit
cloud, and respectively 5,104 and 5,538 small-subunit shape points (26 and
28 Small chains out of 34 in each). The shape prototype declines this pair
and also declines either order of 7WTT paired with 6XU6.

The RNA-anchor experiment accepts 7WTT/7WTZ with 1,567 C4' pairs. Its fit
measured 10.84 Å over 1,566 shared P atoms and 9.91 Å over 5,295 shared
C-alpha atoms, compared with 11.06 Å and 10.56 Å for the file-order P fit.
Shared author identifiers are fixture-specific proxies for correspondence.
The evaluation atoms differ from the RNA fit's C4' anchors, but the file-order
baseline uses P atoms. The RMSDs indicate a substantial residual difference;
an accepted RNA fit does not imply a close fit of these different states.

The tracked `AF-Q13895-F1-model_v6.cif` contains an AlphaFold predicted
single-chain human Bystin model, a ribosome-associated protein rather than
a complete ribosome. It has no inferred large or small shape cloud. The
prototype declines its comparison with 7WTT and with 6XU6 in both directions;
the RNA experiment declines 7WTT/Bystin for lack of RNA anchors. This is one
protein-only example, not a general test of non-ribosomal inputs.

For `4ug0.cif` as reference and `6xu8.cif` as moving, the following are
independently evaluated P atoms from manually identified 18S (`S2`/`B2`) and
28S (`L5`/`A5`) chains, paired by identical bases after global sequence
alignment. The shape calculation does not use P atoms. The sequence alignment
is a proxy, not a validated structural correspondence, especially across
insertions, deletions and conformational changes. There are 1,415 paired 18S
atoms (83.5% identity among aligned positions) and 2,449 paired 28S atoms
(72.4%); these identities are not full-chain coverage.

| Method | 18S P RMSD | 28S P RMSD |
| --- | ---: | ---: |
| File-order P fit | 12.69 | 16.34 |
| Subunit shape | 8.42 | 13.78 |
| RNA sequence-anchor experiment | Declined | Declined |

The RNA experiment declines this pair because one RNA chain fails its
identity/coverage requirements. This single cross-species example does not
establish that a shape fallback is safe.

The diagnostic also reports the best score and best alternative at least
60 degrees away around the subunit axis. These are exploratory measures:
the nearest runner-up may simply be an adjacent 15-degree grid position,
and even a widely separated score gap is not calibrated confidence. Small
scores or sufficient point counts alone must not be treated as confidence;
PCA ambiguity, partial structures, sampling, subunit classification errors
and conformational differences need further study. The shape score uses the
same points as candidate selection, not independent evidence.

#### Illustrative abstention screen

The offline test also exercises a **hypothetical screen**, not application
logic. It divides the square-root shape score and the gap to the best
60-degree-separated alternative by the mean RMS radius of the four subunit
clouds. It also compares the smaller to the larger point count for each
subunit. For illustration only, this screen abstains if the normalized gap
is below 0.02, either count ratio is below 0.5, or the normalized score is
above 0.22. It also abstains when a frame or measurement is unavailable.
These numbers were chosen after inspecting these examples; they are not
validated thresholds or evidence of predictive accuracy.

| Case | Normalized score | Distinct gap | Lowest count ratio | Screen |
| --- | ---: | ---: | ---: | --- |
| 6XU6/6xu8 | 0.133 | 0.078 | 0.989 | Candidate for review |
| 4ug0/6xu8 | 0.150 | 0.060 | 0.917 | Candidate for review |
| 6xu8, first quarter of large cloud | 0.188 | 0.068 | 0.253 | Abstain: counts |
| 6xu8, large/small swapped | 0.242 | 0.001 | 0.642 | Abstain: gap and score |
| Symmetric synthetic clouds | ~0 | ~0 | 1.000 | Abstain: gap |

This screen **misses incompleteness**: removing either the 28S or 18S cloud
still returns a candidate for review. It also returns a candidate when both
inputs are equally truncated to the first quarter of each cloud: relative
counts cannot identify what both datasets lack. That example is a rotated
copy and aligns well to itself; it demonstrates inability to identify
incompleteness, not an observed misalignment. Subunit classification quality,
sampling order, conformational changes and different molecular sizes can also
produce false positives or false negatives. An orientation candidate is not
an accepted or accurate fit, and these checks cannot establish whether a
dataset is a complete ribosome.

#### Arabidopsis comparison using locally supplied fixtures

The optional diagnostic compares `9HES.cif` (reference, OVAC mutant with
thermospermine) with `9H3G.cif` (moving, 80S with tRNAs and mRNA), both
annotated as *Arabidopsis thaliana*. The existing `9H6I.cif` was not used in
this comparison; its separate subsequent evaluation is described above. These related
structures are not independent samples of ribosome diversity.

An earlier description-only classifier assigned 7 large, 1 small and 72 Other
chains in each structure because it missed descriptions such as `Large
ribosomal subunit protein uL22z`. After extending recognition and considering
common-name conflicts, it assigns 44 large, 31 small and 5 Other in each.
One eS32 description has a common-name annotation mentioning L41, and is
conservatively left in Other; the metadata conflict is not proof of its
biological identity. The application may classify additional chains using
species-specific UniProt evidence; this diagnostic does not use it. Shape
measurements still use inferred subsets, not verified complete ribosomes.

With 5,128 shared P and 10,582 shared C-alpha author-identity pairs, respectively:

| Method | Shared P RMSD (Å) | Shared C-alpha RMSD (Å) |
| --- | ---: | ---: |
| File-order P fit, reproduced offline | 0.731 | 0.867 |
| Subunit shape | 0.746 | 0.873 |
| RNA sequence-anchor experiment | Declined | Declined |

The RNA experiment declined because chain `C` had an ambiguous or non-reciprocal
match. The shape score screen labelled this pair a candidate for review; that
does not establish coverage. Author-identity pairing is fixture-specific and
not proof of biological correspondence, and protein evaluation overlaps the
shape input. Neither comparison establishes broader accuracy.

These are optional, locally supplied files; the test is reported as skipped if
either is absent. To reproduce it, place the PDB downloads
[9HES](https://files.rcsb.org/download/9HES.cif) and
[9H3G](https://files.rcsb.org/download/9H3G.cif) in `data/input/` and run the
diagnostic command below. Results above used files with SHA-256 digests
`17869bd8f4ed79289c020f1287a94427befe2c9d46d5e6baccd3e610013122ba`
and `95c34c49f6940ca231bc53af68278f6ee388ef784cdaa1be2e94a38f030a7977`,
respectively; updated PDB revisions can differ.

#### Octopus, Candida and Babesia cross-species comparisons

The optional tests compare `6XU6.cif` as reference with locally supplied
`9EHO.cif` (octopus hybrid 80S), `9SPJ.cif` (*Candida auris* 80S) and
`9YGM.cif` (*Babesia divergens* ribosome). Without UniProt, the revised
classifier assigns 39 large and 28 small of 80 octopus chains, 41 large and
30 small of 76 Candida chains, and 44 large and 33 small of 80 Babesia chains.
In `9SPJ`, an entity
described as eS32 has a common-name entry mentioning L41; it remains Other
because of this conflicting metadata.

The table gives independent phosphorus landmarks paired by global rRNA
sequence alignment (identical bases only), not verified structural
correspondences. Reference chains are `B2` (18S) and `A5` (28S); moving
chains are selected by their explicit 18S and 25S/28S descriptions.

| Pair | Paired 18S / LSU P | File-order P RMSD 18S / LSU (Å) | Shape RMSD 18S / LSU (Å) |
| --- | ---: | ---: | ---: |
| 6XU6/9EHO | 1,246 / 2,139 | 171.03 / 125.45 | 10.31 / 19.45 |
| 6XU6/9SPJ | 1,374 / 2,255 | 174.42 / 124.22 | 11.62 / 17.58 |
| 6XU6/9YGM | 1,245 / 2,133 | 173.92 / 123.35 | 13.37 / 18.39 |

All three shapes pass the hypothetical screen; the RNA experiment declines
each because an RNA match is ambiguous or non-reciprocal. These exploratory
measurements do not justify promotion of the screen or automatic alignment.
The optional data may be downloaded as
[9EHO](https://files.rcsb.org/download/9EHO.cif) and
[9SPJ](https://files.rcsb.org/download/9SPJ.cif) and
[9YGM](https://files.rcsb.org/download/9YGM.cif). Their tested SHA-256 digests
are `86ccff505fd2e22f1c1b12302e2dbd4690a706d5ec1469afc2859b8b4f8c8536` and
`920eb7120915416b4daf08569fe1d1ec059188278e1879407a9d9b3cdcf99246`, and
`5ce33003e940f94e0fcdc6def742bc6b1975b49d5682aebb9c8bc5c8119d0fcc`,
respectively. Each optional comparison is skipped if its local file is absent.

Reproduce the measurements with:

```sh
npx vitest run src/utils/subunitOrientationDiagnostic.test.ts --reporter=verbose
```

Before any user-facing or automatic use, test more partial, non-ribosomal,
cross-species and arbitrarily rotated fixtures; evaluate against independent
correspondences and visual/camera diagnostics; develop and validate
abstention criteria against both positive and adversarial examples; and
validate sessions and downstream realignment. No score threshold is validated
here. Do not silently replace a failed fit with a success-shaped result.

### RNA sequence-anchor initial alignment

Loading Aligned now tries reciprocal RNA sequence-identical C4' anchors by
default, in development and production. This is a coarse initial fit and does
not change manual chain/residue alignment. The earlier query parameter is no
longer required.

Every observed RNA polymer chain must have a unique reciprocal match, at least 20
known identical residues, at least 90% identity among aligned positions and at least
80% identical coverage on both sides. Ambiguous, insufficient, unsupported or
over-budget matching displays a warning and uses the previous initial alignment
method. The status message identifies which method was used. The comparison is limited to 50 million sequence matrix
cells and uses observed residues, not complete deposited sequences.

Console diagnostics use `[Initial Alignment]`; development test API
`getExperimentalInitialAlignment()` reports the outcome. Parsing/fitting errors
remain load errors, not unfitted successes. Save and Save All store the rigid RNA
initial transform separately from subsequent manual structure transforms; old
sessions without that field use their legacy baseline. When reloading a session
with a different baseline for an already loaded dataset, reload the page first.

#### Why 9HES/9H3G declines

The optional diagnostic in `src/utils/initialAlignmentDiagnostic.test.ts`
reproduces the sequence candidate ranking for 9HES as reference and 9H3G as
moving. The chain IDs in the warning are **label** IDs, not necessarily
author IDs. Reference label `C` and `YB` are two copies of `Transfer RNA Phe
GAA`. Each has 76 observed C4' anchors and matches both moving copies
(`C` and `YB`) with the same score, 76 identical pairs and full observed
coverage. Both forward and reverse rankings are tied, so sequence alone
cannot choose a unique reciprocal match. Author IDs also differ for one
copy; matching labels or author IDs by themselves would not establish
correspondence.

There is a second obstacle: messenger RNA label `XB` is a unique sequence
match but has only 12 observed C4' anchors, below the 20-pair minimum.
Resolving the tRNA tie alone would therefore not make the current
all-observed-RNA policy accept this pair.

For investigation only, a separate fit using the four unique reciprocal
matches that meet the existing per-chain thresholds (5.8S, 25S, 5S and 18S
rRNAs) uses 4,828 C4' pairs. Evaluated with shared author-identity anchors,
it yields 0.730 Å over 5,128 P atoms and 0.868 Å over 10,582 protein C-alpha
atoms. These are similar to the file-order fit for this already similarly
oriented pair; shared identifiers and overlapping molecular information do
not prove independent structural correspondence. Under that illustrative
fit, same-label tRNA candidates have about 0.49–0.51 Å C4' RMSD and crossed
candidates about 45 Å, showing spatial context can distinguish these copies
here. This is not a generally validated tie-breaking rule: tRNAs may move,
be absent, or be wrongly matched, and geometry depends on the preliminary fit.

The RNA fit still declines and the previous initial method is used. No chains
are silently omitted and no automatic fallback has been introduced. Before
considering an opt-in partial-rRNA policy, explicitly define which evidence is
required, report omitted chains and coverage, and test missing or mobile
RNAs and unrelated or incomplete structures.

Further broad validation of initial alignment remains useful. The full Mol* library build,
Ribocode type-check, production build and bounded-concurrency test runs have
passed for the current pin; this does not establish that the default PR command
passes in every environment. See the
[ADR's validation update](./decisions/ADR-0001-alignment-quality-gates.md#validation-update-2026-11-24)
for the scope and limitations.

The earlier 5.4.2-based Mol* checkout had Express route-parameter type errors,
and a geometry-only rebuild was used during investigation. That workaround was
not a full library build. Ribocode now pins the shared 5.13.1-based Mol* commit
`901cef218be8f231ebb749160e83d586be77ab34`, which carries forward the geometry
fix originally committed as `2d4fd2c68fe4cdf600ebb38a84e9030bed4f8725`.
Its mapping applies `R * (moving - movingCentroid) + referenceCentroid` and
retains the single-pair translation guard. Build the full library after a
submodule checkout or source change:

```sh
npm run build:lib --workspace=molstar
```

Generated library files are not committed.

```sh
npm run test -- --run src/utils/experimentalInitialAlignment.test.ts
npm run test:e2e:webgl -- e2e/initial-alignment-coordinate-diagnostic.e2e.spec.ts
```


See the [alignment testing reference](./AlignmentTesting.md) for regression checks.
