# Architecture decisions (ADR)

One file per decision: `NNNN-short-title.md`, format of the harness template
([`.harness/docs/adr/TEMPLATE.md`](../../.harness/docs/adr/TEMPLATE.md)): Context → Options → Decision →
Consequences. Status: Proposed · Accepted · Superseded by NNNN. A decision that is not in an ADR is not a decision.
An accepted ADR is never rewritten: it is superseded, or amended with a dated note at the end of the file.
ADRs 0002 to 0007 were accepted on 2026-11-30 (operator) after the first real use case was measured
([FIRST-USE-CASE.md](../FIRST-USE-CASE.md), operator decision `design.validation`, lifted the same day); ADRs 0002 to
0005 record the measurements in a dated section and the decisions the measurements amended.

Every external fact cites an official source read on the date given in the ADR. What could not be verified is
listed under "Open questions" of the ADR, never stated as a fact.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-architecture-and-package-layout.md) | Architecture and package layout: four packages, New Backend System only | Accepted |
| [0002](0002-contracts-first-schemas.md) | Contracts first: Zod is the authoring source, the committed JSON Schema is the public contract | Accepted |
| [0003](0003-apigee-data-access.md) | Apigee data access: Management API v1 + `stats` API, ADC, read-only, scheduled snapshots in the Backstage database | Accepted |
| [0004](0004-drift-and-dormancy-engine.md) | Drift and dormancy engines: pure functions over normalised snapshots | Accepted |
| [0005](0005-entity-model-and-annotations.md) | Entity model: a Space is a `System`, a proxy is a `Resource`; annotation prefix `apigee.googleapis.com/` | Accepted |
| [0006](0006-dependency-and-upgrade-policy.md) | Dependencies: `versions:bump` for Backstage, Dependabot for the rest, scheduled CVE audit | Accepted |
| [0007](0007-configuration-as-code-and-genericity.md) | Configuration as code and genericity: nothing company-specific in the repository | Accepted |

The lot plan that implements these decisions is [`docs/LOTS.md`](../LOTS.md).
