# ROADMAP

This document outlines planned work for upcoming Ribocode versions. It is directional, not a strict guarantee.


## Principles

- Prefer deterministic behavior and strong regression coverage.
- Address bug reports from Ribocode project as the main priority.
- Consider feature requests from Ribocode project as a second priority.
- Refer to issues made via GitHub.


## Recently Completed

### v0.32.0
- Released the planned UI style work tracked by:
- https://github.com/ribocode-slola/ribocode1/issues/129
- https://github.com/ribocode-slola/ribocode1/issues/134
- https://github.com/ribocode-slola/ribocode1/issues/188

## Planned Versions

### v0.33.0 Improve alignment quality.
- The strong 6XU6/6XU8 CU -> CU and weak 7WTT/7WTZ e -> e benchmark fixtures and browser diagnostics are already in place. Keep them as quality gates rather than roadmap tasks.
- Improve production chain realignment correspondence and coverage for difficult or partial chain pairs. In particular, address the current multi-slot limitation where the fit can use only the first selected pair even though metrics report all selected pairs.
- Add targeted regression coverage for residue-key correspondence, gaps, ambiguous keys and multi-slot fitting; verify both in-place and reload-based paths and camera parity.
- Require improvements on weak-case coverage or fit quality without regressing the stable CU -> CU benchmark. Prefer better correspondence over translation-only post-adjustments.


## Tracking and Release Notes

- Released functionality is recorded in [CHANGELOG.md](CHANGELOG.md).
- Alignment validation guidance is documented in [DeveloperGuide.md](DeveloperGuide.md#alignment-regression-testing).
- Alignment quality gates and ownership split are documented in [ADR-0001](decisions/ADR-0001-alignment-quality-gates.md).
- This roadmap should be updated when priorities change or major work lands.
