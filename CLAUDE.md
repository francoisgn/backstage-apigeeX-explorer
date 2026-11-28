# CLAUDE.md

Claude Code reads this file; the rules for every coding agent are in `AGENTS.md`. Product details: [README.md](README.md).

@AGENTS.md

<!-- harness:begin harness -->
## Shared harness: Belayline 0.5.0

This block is managed by `scripts/harness-sync.sh`, which lives in the [Belayline](https://github.com/francoisgn/belayline-agentic-harness) harness repository, not in this repository: do not edit it here (propose changes in the harness). To update: skill `/harness-update`, or, from the root of this repository, clone the harness at the wanted tag next to it (`git clone --depth 1 --branch vX.Y.Z https://github.com/francoisgn/belayline-agentic-harness.git ../belayline`) then run `../belayline/scripts/harness-sync.sh --target .` (`.harness/docs/ADOPTION.md` §Updates).

**Precedence**: the project rules win over the harness. The project records each deviation from the harness, with its reason, in the "Harness overrides" section of its `AGENTS.md`; its settings go in `.harness/config.json`; everything outside this block belongs to the project. Order on a conflict: "Harness overrides" section, then the rest of the project rules (`AGENTS.md`, `CLAUDE.md`), then `.harness/config.json`, then `.harness/docs/`. Report an unresolved conflict in an issue of the project.

@.harness/docs/ESSENTIALS.md

Read as the task requires (not loaded by default): method `.harness/docs/METHODOLOGY.md`, conventions `.harness/docs/CONVENTIONS.md`, lessons `.harness/docs/LESSONS.md` (self-review before every PR), reviews `.harness/docs/REVIEW-ROUNDS.md`, orchestration and model choice `.harness/docs/ORCHESTRATION.md`, branches and releases `.harness/docs/BRANCHING-RELEASE.md`, CI budget and security `.harness/docs/CI-BUDGET.md`, project README `.harness/docs/README-STANDARD.md`, Mac handoff `.harness/docs/MAC-HANDOFF.md`.
Skills: `/intent`, `/lot-start`, `/lot-finish`, `/local-check`, `/review-round`, `/feedback-triage`, `/lessons-check`, `/readme-update`, `/status-report`, `/compliance-review`, `/lesson-propose`, `/harness-update`.
<!-- harness:end harness -->

## The project
Apache-2.0 Backstage plugin to explore, audit and clean up Apigee X platforms at scale: Spaces grouping, a
cross-environment matrix, IaC drift against a desired state exported by the adopter's CI, dormant endpoints from Apigee
Analytics, action links. Four packages planned (ADR 0001, accepted): `plugins/apigee-explorer` (frontend),
`plugins/apigee-explorer-backend` (New Backend System), `plugins/apigee-explorer-common` (contracts and pure engines)
and the optional `plugins/catalog-backend-module-apigee-explorer` (EntityProvider). Public contract for adopters: `schemas/`, `templates/`,
`HOW_TO_INTEGRATE.md`, `docs/iam-permissions.md`. `templates/` at the root is the adopters' directory; the harness is
vendored in `.harness/`. Status: pre-alpha, the code is built in lots (`docs/LOTS.md`). Layout: see README.

## Build and tests
- `bash scripts/local-check.sh` (`--quick` for changed paths): replays `.github/workflows/ci.yml` locally (markdownlint,
  actionlint, JSON validity of `schemas/*.json`, README check, the genericity guard `scripts/genericity-check.py` and
  its tests, harness checks). A missing tool gives INCOMPLETE, never green.
- Node steps (install, `tsc`, lint, test) run in both `ci.yml` and `scripts/local-check.sh` only once a root
  `package.json` exists (the scaffold lot). Backstage upgrades go through `backstage-cli versions:bump`, not Dependabot.
- Linux container is enough; nothing here needs a Mac.

## Project conventions
- Genericity (`docs/DECISIONS.md` › `repo.genericity`): no company-specific or hard-coded value; everything is
  configuration overridden by the adopter's YAML, GitOps.
- English everywhere. Schemas: JSON Schema draft 2020-12, backward compatible (new fields optional or defaulted).
- Backend: read-only access to Apigee, no secret in config examples or logs, New Backend System only.
- Adopter CI templates: actions pinned by SHA, least privilege, workload identity federation, no long-lived key.
- A change to a schema, a template or the playbook updates `HOW_TO_INTEGRATE.md` in the same PR.

## Branches and CI
Model B: a single integration and default branch, `master`, protected (also in `.harness/config.json`). Branches
`<type>/<short-name>` with type in lot, fix, feat, chore, docs. CI: `.github/workflows/ci.yml` (project checks, nothing
on a draft) and `.github/workflows/harness.yml` (labels, hygiene, settings, docs, security, flow dashboard).

## Project-specific labels
In `.github/labels.local.json`: `area: frontend`, `area: backend`, `area: schemas`, `area: templates`, `area: docs`,
`area: ci` (set one per issue at triage, by the code touched) and `fork-change` (reports from forks, see AGENTS.md).
