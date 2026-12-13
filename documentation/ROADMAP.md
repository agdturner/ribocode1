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

### v0.33.0 Investigate alignment correspondence safeguards.
- Investigate difficult and partial chain-pair cases where correspondence coverage is low, ambiguous, or produces a poor shared fit. Define when the application should warn, request confirmation, or block the fit.
- Make further algorithm or policy changes only when supported by reproducible cases, and validate them against the existing strong CU -> CU and weak e -> e regression fixtures.


## Tracking and Release Notes

- Released functionality is recorded in [CHANGELOG.md](CHANGELOG.md).
- Alignment validation guidance is documented in [DeveloperGuide.md](DeveloperGuide.md#alignment-regression-testing).
- Alignment quality gates and ownership split are documented in [ADR-0001](decisions/ADR-0001-alignment-quality-gates.md).
- This roadmap should be updated when priorities change or major work lands.
