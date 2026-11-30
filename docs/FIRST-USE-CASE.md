# First real use case: validation before any irreversible choice

Operator decision of 2026-11-28: **no irreversible choice is made before the plugin's design is checked against the
production data of its first real use case.** ADRs 0002 to 0007 stay **Proposed** until then; the lots that would
fix a public contract or an entity identity are frozen (`status: needs-decision`). This file lists what becomes
irreversible and when, the measurements to take, and the decisions each one closes.

**Genericity** (`docs/DECISIONS.md` › `repo.genericity`, ADR 0007): no production value lands in this repository. What is
recorded here, in the ADRs or in fixtures is an **order of magnitude**, a **yes/no**, or a **response shape with
synthetic names** (`demo-org`, `env-a`, `proxy-001`). No organisation, project, environment, host, team or person name.

## What becomes irreversible, and when

| Element | Becomes irreversible when | Until then |
|---|---|---|
| Annotation prefix `apigee.googleapis.com/` (ADR 0005, DEC-5) | real catalog entities carry it | reversible |
| Entity identity: namespace = Apigee organisation, provider per organisation, `Resource` versus `API` (ADR 0005, DEC-4 #5) | the provider emits entities into a real catalog (a rename orphans the previous entities) | reversible; LOT-016 frozen |
| `spaces` and `desired-state` contracts v1 (ADR 0002) | an adopter's CI produces documents in that format, or a package is published (LOT-029) | reversible; LOT-004 frozen |
| Fixture shapes of the Apigee responses (ADR 0003) | the client and the engines are built on them | reversible; LOT-005 frozen |
| Dormancy unit: proxy per environment (ADR 0004 §2) | never: base path or path suffix is an additive extension | reversible |
| Native Apigee Spaces as a third source (ADR 0005) | never: it can be added later | reversible |
| Dependency policy, configuration as code (ADR 0006, ADR 0007) | never: process rules, amended by a dated note | reversible |

## Measurements to take

Each row: what to measure on the first use case, how, and the decision it closes. Record the answer as an amendment
of the ADR named in the last column (a dated note, or the Decision section while the ADR is Proposed).

| # | Measure | How (read-only) | Closes |
|---|---|---|---|
| M1 | Number of organisations, environments per organisation, API proxies, shared flows, deployments | `organizations.environments.list`, `apis.list`, `sharedflows.list`, `deployments.list` with the identity the plugin will use | ADR 0003: global or per-environment `deployments.list` (no documented pagination), rate-limit defaults, collector schedule and timeout |
| M2 | Does `apis.list` return every deployed proxy with that identity? | compare the proxies named by `deployments.list` with `apis.list` | ADR 0003 §9: `coverage: partial` in practice, IAM guidance of `docs/iam-permissions.md` |
| M3 | Are native Apigee Spaces used? How many, and do they match the intended product grouping? | `ApiProxy.space` on the proxies of M1 | ADR 0005: native Spaces as a third source, or not |
| M4 | How do the existing catalog entities represent the proxies: `API`, `Component`, `Resource`, or nothing? In which namespace? Who owns them? | the adopter's catalog | **DEC-4 (#5)**: `Resource` versus `API`; namespace = organisation (ADR 0005 §3) |
| M5 | What the IaC can export per environment: proxy revision, shared-flow revision, target servers (every compared field, TLS included), flow hooks, KVM names | the adopter's IaC state or plan output, compared field by field with ADR 0004 §5 | ADR 0002 §8: content and required fields of `desired-state`; any attribute the IaC cannot provide |
| M6 | How many distinct base paths and path suffixes carry traffic, per proxy | `stats` with dimensions `proxy_basepath`, `proxy_pathsuffix` over the dormancy window | ADR 0004 §2: dormancy unit stays proxy per environment, or a later lot adds base path |
| M7 | One real response of `deployments.list` and of `flowhooks.list` (and its path and permission) | one call each, names replaced by synthetic ones before anything is shared | ADR 0003 and ADR 0004 open questions; the fixtures of LOT-005 |
| M8 | Does the planned read-only custom role cover every call above? | the calls of M1 to M7 made with that role | `docs/iam-permissions.md` (LOT-027) |

## Lots and decisions

| Item | Until the measurements are in |
|---|---|
| #45 (ADRs 0002 to 0007) | merged as **Proposed**; documentation only |
| LOT-036, LOT-001, LOT-002, LOT-003, LOT-006 | go ahead: tooling, scaffold, CI, configuration reader; no public contract, no entity |
| LOT-004 (contracts) | frozen: waits for M5 |
| LOT-005 (fixtures) | frozen: waits for M1, M2, M7 |
| LOT-016 (EntityProvider) | frozen: waits for M4 and DEC-4 |
| DEC-4 (#5) | open: waits for M4 |

## Procedure

1. The operator takes the measurements M1 to M8 on the first use case and hands over the anonymised answers. An agent
   running in the adopter's environment can take them with the prompt of
   [first-use-case-prompt.md](first-use-case-prompt.md) (read-only, anonymised, one report).
2. Each answer is recorded in the ADR it closes, in one docs PR that also ticks the row here.
3. The operator accepts ADRs 0002 to 0007 (status Accepted, `docs/adr/README.md` updated) and decides DEC-4.
4. The frozen lots move to `status: ready`; their acceptance criteria are adjusted first if a measurement changed them.
