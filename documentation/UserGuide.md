# User Guide

Welcome to the ribocode1 User Guide!

## Table of Contents

- [Data and Mol* Acknowledgements](#data-and-mol-acknowledgements)
- [User Interface](#user-interface)
  - [Tooltips](#tooltips)
- [Chain Selection](#chain-selection)
- [Supported File Formats](#supported-file-formats)
- [Sessions](#sessions)
- [Sequence Comparison (experimental)](#sequence-comparison-experimental)
- [Comparison Movies (experimental)](#comparison-movies-experimental)
- [Troubleshooting Before Reporting Issues](#troubleshooting-before-reporting-issues)


## Data and Mol* Acknowledgements

In publications, users should acknowledge the data sources used, and the underlying [Mol*](https://github.com/molstar/molstar) technology using a citation along the following lines:
- David Sehnal, Sebastian Bittrich, Mandar Deshpande, Radka Svobodová, Karel Berka, Václav Bazgier, Sameer Velankar, Stephen K Burley, Jaroslav Koča, Alexander S Rose: [Mol* Viewer: modern web app for 3D visualization and analysis of large biomolecular structures](https://doi.org/10.1093/nar/gkab314), *Nucleic Acids Research*, 2021; https://doi.org/10.1093/nar/gkab314.


## User Interface

The Ribocode User Interface (UI) is best displayed on a screen at a width of 1200 pixels and a height of at least 800 pixels. UI interaction is normally via a mouse and keyboard.

### Important ownership model

Ribocode has two data roles and two viewer columns:

- `AlignedTo` is the reference dataset role.
- `Aligned` is the dataset-to-align role.
- Column `A` is where you load `AlignedTo`.
- Column `B` is where you load `Aligned`.

Both columns can show controls for both roles in `MoleculeUI`, but data ownership still follows the load points above.

### Theme workflow quick start

Use this flow when working with chain/residue themes:

1. Load `AlignedTo` in Column `A`.
2. Optionally load `Aligned` in Column `B`.
3. Open `Representation Controls` in either column.
4. In `Theme`, choose `Chain` or `Residue` mode.
5. Use `Load` to import a theme file, then pick it in the theme dropdown.
6. Add a representation (or select an existing one) and set that row's `Theme Type` plus `Chain Theme` or `Residue Theme`.
7. Use `Save` to export the currently selected theme.
8. Use `x` to remove a theme that is not currently used by any representation.

Theme library behavior:

- Loaded custom themes are shared and can be applied to either dataset role (`AlignedTo` or `Aligned`).
- Chains and residue types not specified in a loaded custom theme use neutral grey (`#808080`), including their colour-editor swatches. Built-in Default themes retain their normal palettes. Saving a custom theme exports only its explicit entries; the grey fallback does not add rows to the theme or session.
- The top `Theme` selector in `Representation Controls` sets what newly added representations will use by default for that mode.
- Per-representation selectors are authoritative for that specific representation row.

### Tooltips

Most controls in Ribocode provide hover tooltips.

- Tooltips describe what a control does.
- For toggle-style controls, tooltips describe the current state (for example, On/Off).
- For disabled controls, tooltips explain what must happen before the control becomes enabled.

This is especially useful in `Representation Controls`, `Clipping Controls`, and `Select and Zoom Controls`, where some actions depend on current dataset load state and current chain/residue selections.

Residue `Default` behavior:

- Choosing `Default` in a representation's residue selector maps to a role-specific default:
  - `AlignedTo-default-residue-colors` for `AlignedTo` representations.
  - `Aligned-default-residue-colors` for `Aligned` representations.

The UI layout is as follows:
  - Title containing the version with a link to this README.
  - `General Controls`
    - `Session Menu`
      - For loading and saving sessions and troubleshooting reset.
    - `Select Sync`
      - Control for synchronization
    - `Align Subunits`
      - Control for aligning using selected subunits. 
    - `Align Chains`
      - Control for aligning using selected chains.
    - `Align Residues`
      - Control for aligning using selected residues.
  - Column `A`
    - `Mol* Viewer A`
      - `3D Canvas`
    - `MoleculeUI`
      - Components (representation toggles) for:
        - `AlignedTo`
        - `Aligned`
      - Per-representation controls (visibility, opacity, remove) are shown on compact rows below the main molecule visibility control. Opacity is a percentage box (10–100%): type a value or use the arrows to step by 5%.
    - `Load AlignedTo`
      - Button for loading the dataset to align to. Once loaded this is replaced with the name of the AlignedTo data.
    - `Representation Controls`
      - Hidden by default.
      - `Add Representation`
        - Enabled after AlignedTo data load.
        - Allows users to add a new representation.
        - `Theme`
          - Allows users to choose a chain or residue type theme. By default the theme is a chain theme. 
          - select, `x`, `Load`, `Save`
            - Allows users to select remove load and save remove colour themes for chains or residue types. Users choose which theme to detail and this is the one applied when creating a new representation.
          - Custom themes loaded here are available in both `AlignedTo` and `Aligned` colour theme selectors.
          - The `x` button to remove a theme is blocked if the selected theme is currently used by any representation in either viewer.
    - `Clipping controls`
      - Hidden by default.
      - Allows users to modify clipping in Mol* viewer using number boxes (`Min Near` from 0.1 to 100, `Clip Radius` from 0 to 99).
      - `Min Near` controls and syncs with the Mol* Min Near setting. Type a value or use the arrows (or keyboard arrow keys) to step by 1. This has a `Reset` to reset to the Mol* default for the current zoom.
      - `Clip Radius` controls and syncs with the Mol* Clip Radius setting. Type a value or use the arrows (or keyboard arrow keys) to step by 1. This has a `Reset` to reset to the Mol* default for the current zoom.
    - `Select and Zoom Controls`
      - Hidden by default.
      - Allows users to select parts of the AlignedTo data, zoom to it, highlight it and show details of it.
      - `Visibility Controls`
        - Hidden by default.
        - Includes:
          - `Zoom extraRadius` and `minRadius`.
          - `Highlight display` (`Highlight (halo)`, `Colour overlay`, `Hybrid`).
          - `Dim unselected` with adjustable `Unselected opacity` (default 5%).
      - `Subunit Controls`
        - Hidden by default.
        - For subunit selection, zoom, highlight and inspection via:
          - `Select`
          - `Zoom` `Highlight` `Inspect`
            - Each selection's `Inspect` control is independent: several selections can be on together, and turning one off keeps the others inspected.
            - Each selection's `Highlight` control is also independent. Turning one off leaves the others highlighted in both viewers. Chain and residue Highlight buttons for the same selection stay in sync; highlights follow reordered selections and are saved with sessions.
            - The Highlight button above the selections turns all selections with selected residues on, or turns all active selection highlights off when all are on.
            - Inspection details combine active selections from AlignedTo in the left viewer and Aligned in the right viewer. Mol* cannot show native inspection for both structures simultaneously in one viewer.
            - In inspection's ball-and-stick view, carbon atoms use the active dataset's chain or residue colour theme, for both the inspected selection and nearby surroundings. Other atoms keep their element colours (for example oxygen red and nitrogen blue), and interaction indicators keep their interaction-type colours. Changing or editing the active theme updates existing inspection views.
            - The Inspect button above the selections turns all selections with selected residues on, or turns them all off when all are on. Inspection state follows reordered selections and is restored when loading a saved session.
      - `Translation Components Controls`
        - Hidden by default.
        - Located directly above `Place Controls`.
        - Provides inferred structural-component controls for:
          - `tRNA chains`
          - `mRNA chain`
          - `Nascent peptide chain`
        - Each component row provides `Zoom` `Highlight` `Inspect`.
      - `Place Controls`
        - Hidden by default.
        - Provides inferred ribosome places (for example A/P/E sites when labels are present).
        - Exit-tunnel/tRNA-path place rows are hidden until a reference-based localization method is added.
      - `Chain Controls`
        - Hidden by default.
        - `Zoom` `Highlight` `Inspect`
          - The zoom, highlight and inspect controls for all chain and residue selections.
        - `Include Uniprot accession in labels`
          - Allows users to choose whether or not to include Uniprot accession in labels in the select tables.
          - Uniprot cache summary
            - A summary of Uniprot data caching.
        - `Selected 1`
          - Shows the currently selected chain 1.
        - This allows the selected chain 1 to be, zoomed, highlighted and inspected via:
        - `Zoom` `Highlight` `Inspect`
        - `Select 1`
          - Hidden by default.
          - `Select`
            - A searchable selection tool that allows for a single chain to be selected.
          - `Residue Controls`
            - Hidden by default.
            - Disabled until chain 1 is selected.
            - For residue selection, zoom, highlight and inspection via:
              - `Select`
              - `Zoom` `Highlight` `Inspect`
        - `Select 2`
          - Hidden by default.
          - Disabled until chain 1 is selected..
          - `Select`
            - A searchable selection tool that allows for a single chain to be selected.
          - `Residue Controls`
            - Hidden by default.
            - Disabled until chain 2 is selected.
            - For residue selection, zoom, highlight and inspection via:
              - `Select`
              - `Zoom` `Highlight` `Inspect`
    - `Show Advanced Mol* Controls` button (collapsed by default)
      - Includes Sequence, Left Panel, Structure Tools, and Log sections.
      - After toggling an additional menu appears in the Mol* viewer to access more functionality from there.
      
  - Column `B`
    - `Mol* Viewer B`
      - `3D Canvas`
    - `MoleculeUI`
      - Components (representation toggles) for:
        - `Aligned`
        - `AlignedTo`
      - Per-representation controls (visibility, opacity, remove) are shown on compact rows below the main molecule visibility control. Opacity is a percentage box (10–100%): type a value or use the arrows to step by 5%.
    - `Load Aligned`
      - Button for loading the dataset to align. Once loaded this is replaced with the name of the Aligned data.
      - Button disabled until AlignedTo data load.
    - `Representation Controls`
      - Hidden by default.
      - `Add Representation`
        - Enabled after AlignedTo data load.
        - Allows users to add a new representation.
        - `Theme`
          - Allows users to choose a chain or residue type theme. By default the theme is a chain theme. 
          - select, `x`, `Load`, `Save`
            - Allows users to select remove load and save remove colour themes for chains or residue types. Users choose which theme to detail and this is the one applied when creating a new representation.
          - Custom themes loaded here are available in both `AlignedTo` and `Aligned` colour theme selectors.
          - The `x` button to remove a theme is blocked if the selected theme is currently used by any representation in either viewer.
    - `Clipping controls`
      - Hidden by default.
      - Allows users to modify clipping in Mol* viewer using number boxes (`Min Near` from 0.1 to 100, `Clip Radius` from 0 to 99).
      - `Min Near` controls and syncs with the Mol* Min Near setting. Type a value or use the arrows (or keyboard arrow keys) to step by 1. This has a `Reset` to reset to the Mol* default for the current zoom.
      - `Clip Radius` controls and syncs with the Mol* Clip Radius setting. Type a value or use the arrows (or keyboard arrow keys) to step by 1. This has a `Reset` to reset to the Mol* default for the current zoom.
    - `Select and Zoom Controls`
      - Hidden by default.
      - Allows users to select parts of the AlignedTo data, zoom to it, highlight it and show details of it.
      - `Visibility Controls`
        - Hidden by default.
        - Includes:
          - `Zoom extraRadius` and `minRadius`.
          - `Highlight display` (`Highlight (halo)`, `Colour overlay`, `Hybrid`).
          - `Dim unselected` with adjustable `Unselected opacity` (default 5%).
      - `Subunit Controls`
        - Hidden by default.
        - For subunit selection, zoom, highlight and inspection via:
          - `Select`
          - `Zoom` `Highlight` `Inspect`
      - `Translation Components Controls`
        - Hidden by default.
        - Located directly above `Place Controls`.
        - Provides inferred structural-component controls for `tRNA chains`, `mRNA chain`, and `Nascent peptide chain`.
        - Each component row provides `Zoom` `Highlight` `Inspect`.
      - `Place Controls`
        - Hidden by default.
        - Provides inferred ribosome places (for example A/P/E sites when labels are present).
        - Exit-tunnel/tRNA-path place rows are hidden until a reference-based localization method is added.
      - `Chain Controls`
        - Hidden by default.
        - `Zoom` `Highlight` `Inspect`
          - The zoom, highlight and inspect controls for all chain and residue selections.
        - `Include Uniprot accession in labels`
          - Allows users to choose whether or not to include Uniprot accession in labels in the select tables.
          - Uniprot cache summary
            - A summary of Uniprot data caching.
        - `Selected 1`
          - Shows the currently selected chain 1.
        - This allows the selected chain 1 to be, zoomed, highlighted and inspected via:
        - `Zoom` `Highlight` `Inspect`
        - `Select 1`
          - Hidden by default.
          - `Select`
            - A searchable selection tool that allows for a single chain to be selected.
          - `Residue Controls`
            - Hidden by default.
            - Disabled until chain 1 is selected.
            - For residue selection, zoom, highlight and inspection via:
              - `Select`
              - `Zoom` `Highlight` `Inspect`
        - `Select 2`
          - Hidden by default.
          - Disabled until chain 1 is selected..
          - `Select`
            - A searchable selection tool that allows for a single chain to be selected.
          - `Residue Controls`
            - Hidden by default.
            - Disabled until chain 2 is selected.
            - For residue selection, zoom, highlight and inspection via:
              - `Select`
              - `Zoom` `Highlight` `Inspect`
    - `Show Advanced Mol* Controls` button (collapsed by default)
      - Includes Sequence, Left Panel, Structure Tools, and Log sections.
      - After toggling an additional menu appears in the Mol* viewer to access more functionality from there.
```
+-------------------------------------------------------------+
|      RiboCode Mol* Viewer Version (README | User Guide)     |
+-------------------------------------------------------------+
|                       General Controls                      |
|                       ----------------                      |
|         Session | Sync | Align   | Align  | Align           |
|           Menu  |      | Subunit | Chains | Residues        |
+------------------------------+------------------------------+
|          Column A            |           Column B           |
|          --------            |           --------           |
|  +------------------------+  |  +------------------------+  |
|  |                        |  |  |                        |  |
|  |       Mol* Viewer A    |  |  |       Mol* Viewer B    |  |
|  |        3D Canvas       |  |  |        3D Canvas       |  |
|  |                        |  |  |                        |  |
|  |                        |  |  |                        |  |
|  +------------------------+  |  +------------------------+  |
|         MoleculeUI           |          MoleculeUI          |
|         ----------           |          ----------          |
| AlignedTo                    | AlignedTo                    |
| Aligned                      | Aligned                      |
| --------                     | --------                     |
| Load AlignedTo               | Load Aligned                 |
| --------                     | --------                     |
| Representation Controls      | Representation Controls      |
|  Add Representation          |  Add Representation          |
|   Theme                      |   Theme                      |
|    Load/Save                 |    Load/Save                 |
|    Colours                   |    Colours                   |
| --------                     | --------                     |
| Clipping Controls            | Clipping Controls            |
|  Min Near                    |  Min Near                    |
|  Clip Radius                 |  Clip Radius                 |
| ------------------------     | ------------------------     |
| Select and Zoom Controls     | Select and Zoom Controls     |
|  Visibility Controls         |  Visibility Controls         |
|   Zoom extra/min Radius      |   Zoom extra/min Radius      |
|   Highlight display          |   Highlight display          |
|   Dim unselected             |   Dim unselected             |
|  Subunit Controls            |  Subunit Controls            |
|   Select                     |   Select                     |
|   Zoom Highlight Inspect     |   Zoom Highlight Inspect     |
|  Translation Components      |  Translation Components      |
|   Controls                   |   Controls                   |
|   Zoom Highlight Inspect     |   Zoom Highlight Inspect     |
|  Place Controls              |  Place Controls              |
|   Zoom Highlight Inspect     |   Zoom Highlight Inspect     |
|  Chain Controls              |  Chain Controls              |
|   Zoom Highlight Inspect     |   Zoom Highlight Inspect     |
|   Include UniProt | Uniprot  |   Include UniProt | Uniprot  |
|   accession in    | cache    |   accession in    | cache    |
|   labels          |          |   labels          |          |
|   Selected 1                 |   Selected 1                 |
|   Select 1                   |   Select 1                   |
|    Select                    |    Select                    |
|    Zoom Highlight Inspect    |    Zoom Highlight Inspect    |
|    Residue Controls          |    Residue Controls          |
|     Select                   |     Select                   |
|     Zoom Highlight Inspect   |     Zoom Highlight Inspect   |
|   Selected 2                 |   Selected 2                 |
|   Select 2                   |   Select 2                   |
|    Select                    |    Select                    |
|    Zoom Highlight Inspect    |    Zoom Highlight Inspect    |
|    Residue Controls          |    Residue Controls          |
|     Select                   |     Select                   |
|     Zoom Highlight Inspect   |     Zoom Highlight Inspect   |
| ---------------------------  | ---------------------------  |
| Advanced Mol* Controls       | Advanced Mol* Controls       |
| (Sequence/Tools/Log panels)  | (Sequence/Tools/Log panels)  |
+-------------------------------------------------------------+
```

## Chain Selection

When data are loaded, Ribocode enriches chain labels used in the `Select` tables for each dataset (`AlignedTo` or `Aligned`). Users can use the search box to quickly find chains by any part of the label, including:
  - label chain ID (e.g., `ZB`),
  - auth chain ID (e.g., `auth CU`),
  - UniProt accession,
  - RP family name,
  - molecule description (e.g., `L22`).

Selecting a chain is done by selecting a row in the table.

Ribocode combines metadata from the loaded mmCIF file and lookup tables to build a richer chain label.

Depending on available metadata, labels can include:
- RP family name (from `RP_name_table_uniprot.csv` lookup),
- UniProt accession and/or gene name,
- original chain identity with auth preserved (`<label> [auth <auth>]`),
- molecule description from mmCIF entity metadata.

Example enriched label:

`eL22 | P35268 | ZB [auth CU] | Ribosomal protein L22-like protein`

### UniProt toggle behavior

- `Include UniProt accession in labels` controls whether accession codes are shown in chain label text.
- There is a control for each of `AlignedTo` and `Aligned` which can be configured independently.
- Each chain section also displays UniProt cache progress (`cached`, `pending`, `in-flight`).
- The per-dataset toggle state is saved and restored as part of session `uiState`.

## Supported File Formats

This section defines what can be loaded in each file picker.

### 1) Structure datasets (`Load AlignedTo`, `Load Aligned`)

- Required format: [CIF/mmCIF text structure files](https://www.iucr.org/resources/cif/spec/version1.1).
- Expected extensions: `.cif` or `.mmcif`.
- Ribocode validates both:
  - filename extension (`.cif` / `.mmcif`), and
  - file content looks CIF-like.
- If either check fails, loading is rejected with a user-facing message.

Examples:
- `4UG0.cif`
- `6XU8.cif`

### 2) Colour/theme files (`Load` in Representation Controls)

Supported theme file extensions:
- `.csv`, `.tsv`, `.txt`, `.json`

Supported table shapes:
- Chain themes: two columns equivalent to `chain,color`

```csv
chain,color
LY,#3366FF
e,#FF8800
```

- Residue themes: two columns equivalent to `residue_type,color`

```csv
residue_type,color
ALA,#8CFF8C
LYS,#4747B8
G,#32CD32
```

Header aliases accepted:
- chain: `chain`, `chain_id`, `pdb_chain`, `auth_asym_id`, `label_asym_id`
- residue type: `residue_type`, `residue`, `residue_name`, `comp_id`
- color: `color` or `colour`

Notes:
- Legacy multi-column mapping files (for example `mapping_with_colour_animal.txt`) are not the target format for current colour loading.
- For chain themes, values should be chain IDs.
- For residue themes, values should be residue codes (for example `ALA`, `LYS`, `G`).

### 3) Session files (`Session > Load`, `Session > Load All`)

- Session files are JSON (`.json`).
- `Load` restores session state and then asks you to manually select required datasets.
- `Load All` restores state and embedded data from a single session file (when present).


## Sessions

A user starting from scratch starts a session by loading a dataset in [CIF](https://www.iucr.org/resources/cif/spec/version1.1) file format via the `Load AlignedTo` button. As the data load, the coordinates for all the atoms are centralized so that the coordinate origin is at the centre.

When the `AlignedTo` dataset is loaded several things happen:
  - The `Sync` control becomes actionable.
  - The `Load AlignedTo` button is replaced by the name of the dataset loaded.
  - The `AlignedTo` Select and Zoom Controls become actionable.
  - The `Load Aligned` button becomes actionable.
  - The `MoleculeUI` for `AlignedTo` in both columns populates and becomes actionable.
  - A default `cartoon` style 3D visual representation of the dataset appears in `Viewer A`.
  - In `Viewer B`, the loaded `AlignedTo` dataset is hidden by default.
    - Users can action the `AlignedTo` visibility (eye) button to toggle visibility.

Next, the user can do several things:
  - Additional representations can be added via the `+` button in the `Add Representation` component. Initially this is set to add a `spacefill` representation, but other representation types can be selected.
  - Representation can be removed from the `MoleculeUI` components using the `x` buttons.
  - Custom colour themes can be loaded from file via the actionable `Load Colours` button and then selected in either column.
  - The 3D representation of the dataset in `Viewer A` can be rotated, zoomed and panned using mouse controls as normal with a Mol* viewer.
  - Turn on Mol* `Selection Mode` in either viewer and pick `AlignedTo` or `Aligned` residues in the viewport or in **Show Advanced Mol* Controls → Sequence**. Ribocode checks picked residues in the chain's existing slot, including `Select 4` and later, or uses the first empty one of `Select 1`–`Select 3` for a new chain. If those three slots are full, a pick on a new chain does not replace them; select that chain in an additional slot first. Both viewers showing the same dataset display the same residue markers, even with camera synchronization off. Picking residues in one dataset does not change the other dataset's selections. While a slot's residue `Highlight` is active, checking or unchecking its residues updates their Mol* markers. Deselecting residues in Mol* unchecks them in Ribocode but keeps each chain in its slot, even when no residues remain checked. Use Ribocode's chain removal control to remove a chain. Turning off Ribocode's residue highlight removes the markers but keeps the chain and residue selections.
  - An `Aligned` dataset can be loaded via the `Load Aligned` button.
  - Subunits and chains can be selected and once selected more things can be done...
  
* When `Aligned` loads, Ribocode first tries to align matching RNA chains to `AlignedTo`. If it cannot establish sufficiently reliable matches, a message explains why and Ribocode uses its previous initial alignment method instead. A status message records which approach was used. Either initial fit is a starting point: use `Align Chains` or `Align Residues` to refine the region of interest. Save and Save All preserve the RNA-based initial fit and subsequent manual alignment. If a session uses a different initial fit or reference for an already-loaded `Aligned` file, reload the page before loading that session.
* In `Viewer A`, the loaded `Aligned` dataset is hidden by default. Use the `Aligned` visibility (eye) button in `MoleculeUI` to show it.
* If a chain is selected, residue selection from that chain is supported and the `Zoom`, `Highlight` and `Inspect` controls become actionable for the chain.
* With `Dim unselected` enabled, a chain theme keeps all selected chains undimmed, including additional selection slots; a residue theme keeps the selected residues across those slots undimmed. Unselected regions are grey and their transparency is controlled by `Unselected opacity`: 100% is opaque and 0% is fully transparent, and the default is 5%. Type a whole percentage or use the box's arrows (or the keyboard arrow keys) to step by 5%; values outside the range are corrected when you press Enter or leave the box. The setting is independent for AlignedTo and Aligned and does not require the highlight buttons to be on.
* Every selected chain has its own residue controls, including dynamically added `Select 4` and later slots. Open a slot and choose `Show Residue Controls` to select residues, use bulk or residue-type actions, and zoom, highlight or inspect them. `Select Shared` compares the corresponding slots in the two datasets. Removing or changing a chain clears later slots and their residue selections. Session save/load preserves each chain's residue selections, including an empty selection.
* Use the `Up` and `Down` buttons beside a selected chain to swap it with the adjacent selected chain. Its residue selection moves with it. Reordering affects only that dataset, and the new order is saved in sessions. `Select 1` is the primary chain used by default chain alignment, while `Select Shared` compares corresponding slots, so moving a chain can change those pairings.
* Residue labels in `Select` follow Mol* style: `code number [auth n]` (for example `GLY 70 [auth 70]`, `A 12 [auth 12]`).
* If a residue is selected then residue `Zoom`, `Highlight` and `Inspect` controls become actionable.
* If chains are selected for both `AlignedTo` and `Aligned` molecules, the `Align Chains` button can be actioned to apply chain-based re-alignment. If actioned, the `Aligned` viewer camera is set to match with the `AlignedTo` viewer camera (zoom, pan target, and orientation) so both viewers show the same viewpoint respectively.

### Reviewing subunit assignments

Ribocode infers Large and Small subunit membership from ribosomal protein and rRNA descriptions and, when available, UniProt ribosomal protein family mappings. Explicitly named subunit protein families such as `Large ribosomal subunit protein uL22` are included. Common-name annotations are checked for conflicts and the L41 exception but do not by themselves establish an assignment. Chain-ID prefixes alone are not reliable indicators. Some rRNAs, proteins, associated factors and conflicting annotations cannot be classified confidently; these remain in `Other`, which also acts as the unassigned bucket. The L41 / eL41 location exception is left for review. Inferences are not guaranteed to be biologically correct.

Open `Show Select and Zoom Controls`, then `Show Subunit Controls`, and expand `Review AlignedTo subunit assignments` or `Review Aligned subunit assignments` to see each chain's automatic assignment and evidence. Use the search box to filter by chain, assignment or evidence; clearing it shows all chains again without changing their assignments. The other / unassigned count always covers the entire dataset. Choose Large, Small or Other to override an individual chain; choose `Automatic` to remove its override. The assignments are shared between the two viewers for the same dataset and determine subunit selection, chain filtering, zoom, highlighting, inspection and alignment. Select Large, Small or Other to enable subunit actions; until then, all chains remain available in Chain Controls. Older sessions with the former All selection open with no subunit selected, and any whole-structure subunit highlight or inspection is turned off. Review the chains before using `Align Subunits`. Overrides are saved by both Save and Save All, and reset when a file is loaded into that dataset. Sessions saved before this feature have no overrides and use automatic inference.

### Re-align implementation note

- Chain re-alignment now prefers an in-place transform of the currently loaded aligned structures for faster iteration.
- Console diagnostics for re-alignment include fit-quality metrics (`movingSelectedAtomCount`, `referenceSelectedAtomCount`, `atomPairCount`, and `rmsd`). These can be examined when debug flags are enabled.

Ribosome data can be downloaded from the [RCSB Protein Data Bank](https://www.rcsb.org/pages/about-us/index) in CIF format. Two datasets which align well are: [4ug0](https://files.rcsb.org/download/4UG0.cif); and [6xu8](https://files.rcsb.org/download/6XU8.cif).

Synchronization is `Off` by default. If selected to be `On`, camera changes (rotation/pan/zoom) from the active viewer are propagated to the other viewer as relative deltas.

Please refer to the [Mol* viewer Documentation](https://molstar.org/viewer-docs/) for details of the Mol* UI. Each Ribocode viewer shows the Mol* 3D canvas and viewport buttons, while the additional Mol* panels (sequence, left panel, structure tools and log) are hidden by default. Use `Show Advanced Mol* Controls` in a column to open them below that viewer, and `Hide Advanced Mol* Controls` to close them. When selection mode is active, its toolbar appears across the top of the viewer; scroll the toolbar horizontally if the column is too narrow to show every action.

Users can save and load a session via the `Session` menu. A `Load` rather than a `Load all` does not load the data. For security reasons data loading is a manual process, but once the `AlignedTo` and `Aligned` data are selected, the representations are recreated and the loaded session should be in the same state as when the session was saved.

Session `uiState` persists `Residue Zoom` settings, per-dataset `Include UniProt accession in labels` settings, highlight toggle states, and selection display preferences (`Highlight display`, `Dim unselected`, and `Unselected opacity`), so visual behavior is restored consistently when a session is loaded.

Residue highlights created by Mol* selections are also saved and restored when
the corresponding dataset is loaded. If a residue highlight was turned off
before saving, its checked residue selection remains but its marker stays off.
Older sessions saved before this feature do not contain Mol* highlight state.
Residues sharing an author number but having different insertion codes are
listed and mirrored separately.

The `Session` > `Save All` saves all the data and all the UI state into a single file so that this can be shared and reloaded using `Session` > `Load All`.

## Sequence Comparison (experimental)

Select a protein chain in the same selection slot in each dataset, then open `Compare sequences` and choose that slot. The panel aligns residues with observed C-alpha atoms using BLOSUM62. It marks matches (`|`), substitutions (`.`), gaps (`-`) and unknown residues (`?`), and reports identity and match coverage. Residues without observed C-alpha atoms, including unobserved terminal residues, are not included; `^` marks internal breaks in observed sequence positions. Hover over a residue or expand its block's residue correspondence for identifiers from both datasets.

Identity is the number of matches divided by columns containing a residue from each chain; unknown residues count in the denominator but not as matches. Match coverage divides the number of matches by the observed residue count in each chain.

Click a letter or gap to toggle its alignment column; shift-click selects a range. Use left/right arrow keys to navigate, and shift-arrow to extend a selection. The category buttons select or deselect matches, substitutions, gaps or unknowns without changing other categories; matching-stretch buttons toggle complete stretches. Selected columns are marked on both rows. An alignment gap indicates a residue on only one side of the alignment, not necessarily a residue missing from the experimental structure. Weak or ambiguous alignments can be selected, but warnings indicate that their pairings should be treated with caution.

Selected residues appear as independent ball-and-stick highlights in each viewer. Like inspection, carbon atoms use the active dataset's chain or residue colour theme and other atoms use element colours; the highlight updates when the theme changes. Residues with unavailable or ambiguous identifiers cannot be highlighted or added to a movie and are reported. `Clear comparison selection`, closing the panel or choosing another chain pair removes only that selection and highlight, without changing normal residue selections or highlights. Comparison selections are not saved with sessions.

Use `Add selected residues to movie inspection` to add the comparison selection to the corresponding movie stop. The stop must already have the selected residues in its regular Residue Controls on the relevant sides, and each occupied movie slot must be complete. Existing inspection choices and orbit settings are preserved. The movie independently determines which residues are paired: in particular, a selected substitution may be visited as two separate residues, not as the displayed alignment pair. Review the movie inspection itinerary and enable `Fly along axis` for the stop.

## Comparison Movies (experimental)

These experimental controls make a synchronized side-by-side movie of the two datasets that visits the selected residues. Open them with the `Movie` button next to `Align Residues`; it is enabled once residues are selected, and clicking it again closes the panel. While a movie previews or exports, other controls are blocked. During preview, use `Pause` to hold the current view and interact with the viewer canvases and the `Sync` control. Sync changes persist after the preview; other controls remain blocked. `Play` smoothly returns any moved cameras to the planned view and resumes, while `Stop` ends the preview and restores the original views. During export, `Cancel export` stops rendering and restores the views without downloading a partial movie. Exported files are saved by the browser as downloads.

### Residue tour

Select chains and residues in both datasets first. The tour uses the current selections automatically, pairing the same selection slot on each side and visiting occupied slots in order; the planned stops are listed in the `Tour selected` panel. Change the selection order in the existing selection controls. Each occupied slot must have a chain and selected residues in both datasets; incomplete pairs are reported rather than skipped.

Each stop in the list has its own motion checkboxes, `Orbit horizontal`, `Orbit vertical` and `Fly along axis` (all ticked by default), and its own duration: 24 seconds (fast), 48 seconds (normal, the default) or 96 seconds (long). Ticked motions run in that order. A stop with no motions ticked realigns, zooms in, pauses and zooms out over a fixed 8 seconds, so its duration is disabled. The panel shows the total duration, including 4 seconds at the end to restore the initial view. These settings are kept when the panel is closed and reopened, and are saved with the session (`Save` and `Save All`), together with whether the panel is open. Loading a session without movie settings resets them to the defaults. Settings belong to stop positions, so if the selection slots change, each stop keeps the settings of its position in the list. Use `Preview residue tour` or `Export residue tour MP4` (saved as `ribocode-residue-tour.mp4`). During a preview the status shows the current stage and residues.

For experimental close-ups, enable `Visit selected residues during flight` for each desired stop. Choose any of the residues already selected for that stop, separately for each dataset. You can select individuals, all residues, or all residues of a type; these choices do not alter the regular Inspect controls or the stop's alignment. Each selected residue is visited individually. When reliable correspondence is available and both corresponding residues are selected, they are inspected together; otherwise each is visited separately, with the other viewer remaining on the flight. Guarded protein sequence correspondence can pair residues even when their insertion codes are unknown; ambiguous residue identifiers remain unmatched. The panel lists the visits and explains the correspondence used; the movie orders them by position along the outbound flight, rather than by their order in the list. Each visit adds 8 seconds to the tour. Optionally enable horizontal and/or vertical inspection orbits for a stop; each adds four seconds per visit, in preview and export. Each chosen stop must have `Fly along axis` enabled and a sufficiently elongated selection; otherwise the tour reports an error. Visit settings remain while the panel is closed, but are not saved in sessions.

For example, load `6XU6.cif` as AlignedTo and `6xu8.cif` as Aligned, select chain `CU` with all its residues in the first slot of each dataset, and chain `CP` with all its residues in the second slot. Enabling `Dim unselected` with a residue colour theme makes the selected chains stand out.

Each stop fits the Aligned structure independently to AlignedTo. Like the current **Align Residues** operation, it pairs selected atoms by their order in the structures, truncating any excess atoms; it does not establish residue or atom correspondence. The report gives ordered pair counts, selected atom counts and RMSD. Inspect the result carefully before interpreting it, particularly for dissimilar chains or selections with missing atoms. Insufficient or collinear coordinates are rejected.

Preview and export use the same timeline: a full-extent view, then at each stop a gradual rigid realignment, zoom in, the ticked motions and zoom out, then a return to the initial alignment and full-extent view for looping. Each orbit is a full turn around the selection, returning to the starting view; before flying along the axis after an orbit, the camera moves smoothly to the start of the flight. Longer stops move more slowly and take proportionally longer to export. The movement shows a **change of alignment**, not molecular deformation. The movie preserves existing representation, colour and dimming settings. After completion, cancellation or error, the pre-tour representations and cameras are restored and camera synchronization resumes as before.

Export creates a side-by-side H.264 MP4. Choose `Export resolution`: Standard (720 × 392, the default), High (1440 × 784) or Very high (2160 × 1176). Each viewer is rendered directly at the selected resolution, with proportionally scaled headers, rather than enlarging a smaller image. Choose `Frame rate`: 12 fps (faster export, the default) or 24 fps (smoother motion). These options affect export only, not preview, movement speed or stop durations, and persist through panel closing and session save/load. Older sessions default to Standard / 12 fps.

Movies are labelled by dataset name (for example `6XU6`) and the current stage and residues. If a dataset name is unavailable, its role (`AlignedTo` or `Aligned`) is used. Each exported viewport is square, so its framing may differ from the on-screen viewer. To keep this experimental export practical, image-pass multisampling and illumination are disabled during rendering and restored afterwards. Rendering runs locally and can take considerably longer than the movie duration for large structures. High renders four times as many pixels and Very high nine times as many as Standard; 24 fps doubles the number of frames. Higher settings increase export time and memory use, especially for long tours. Stop any other Mol* animations first, and avoid changing viewer settings until it finishes.

`Fly along axis` is a tracking shot along the selected residues. After realignment, one straight line is fitted through both datasets' selected residues together, along their longest spread, using each residue's CA atom (P or C4′ for nucleotides, otherwise the residue centre). Both viewers follow this same line, in the same direction, even when the two selections differ in residue order or numbering. The line runs from the end nearest the first selected AlignedTo residue towards the last, ignoring the outermost 5% of residues at each end. The camera zooms in to the start of the line and looks at it from the side where the selection appears widest, keeping the line horizontal on screen. It tracks along the line, orbits 180° around the far end, then tracks back so the return pass shows the other side. The depth slab is wide enough to include most selected residues, at least 20 Å either side. The Aligned viewer looks from the same side as the AlignedTo viewer. The status shows each dataset's selected residue nearest the current point on the line; residue numbers need not match. If a selection is roughly round (its longest spread is less than 1.2 times the next), the flight is skipped at that stop, or, if it is the only motion ticked, the stop orbits horizontally and vertically instead; the fit report says so. The straight line gives an overview of the selection and does not follow local twists or imply residue-level correspondence.

## Troubleshooting Before Reporting Issues

If you see unexpected behavior (for example unusual alignment/orientation, stale labels, or controls not reflecting recent actions), run:

- `Session > Reset Local Caches`

This performs a local troubleshooting reset for Ribocode in your browser and reloads the app. It clears local browser state used by Ribocode, including:

- local storage/session storage
- IndexedDB entries
- service worker registrations
- cache storage entries

Recommended issue-reporting workflow:

1. Reproduce the problem once.
2. Run `Session > Reset Local Caches`.
3. Repeat the same steps.
4. If the issue still occurs, report it with the exact dataset filenames and steps.

If the issue disappears after reset, include that detail in your report as it helps triage stale-state problems faster.
---