# backstage-apigeeX-explorer

[![CI](https://github.com/francoisgn/backstage-apigeeX-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/francoisgn/backstage-apigeeX-explorer/actions/workflows/ci.yml)
![Backstage](https://img.shields.io/badge/Backstage-plugin-9BF0E1?logo=backstage&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-plugin_code-3178C6?logo=typescript&logoColor=white)
![Apigee X](https://img.shields.io/badge/Apigee-X-4285F4?logo=googlecloud&logoColor=white)
![Status](https://img.shields.io/badge/status-pre--alpha-orange)
![AGENTS.md](https://img.shields.io/badge/AGENTS.md-any_agent-111111)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

> **A Backstage plugin to explore, audit and clean up Apigee X platforms at scale.** One cross-environment matrix of
> your proxies, the drift between your infrastructure-as-code and what really runs, and the endpoints nobody calls any
> more. Built for platform teams, and ready for a coding agent to integrate in your company.

**TL;DR**: on a large Apigee X platform nobody can answer "what is deployed where, does it match the code, and is it
still used?" without scripts and spreadsheets. This plugin answers it inside Backstage: proxies grouped into
**Spaces**, a matrix across environments, **drift** against the desired state your IaC pipeline exports, **dormant
endpoints** found from Apigee Analytics, and links to the right action. The repository is also **agent-ready**: a
coding agent in your company can integrate it by following [HOW_TO_INTEGRATE.md](HOW_TO_INTEGRATE.md). Status:
**pre-alpha, no code yet** (see [Progress](#progress)).

## What it changes, concretely

| Without it | With it |
|---|---|
| Apigee proxies are listed per organization and environment in the Cloud console | A **Spaces** view groups them the way your teams think (`schemas/spaces.schema.json`) |
| Comparing `dev`, `test` and `prod` means opening each environment | One **cross-environment matrix**: which revision of which proxy runs where |
| Nobody knows if production still matches the Terraform or Apigeecli state | **IaC drift**: the real platform against a desired state exported by your CI (`schemas/desired-state.schema.json`) |
| Dead or dormant endpoints stay for years, nobody dares to remove them | **Dormant endpoints** from Apigee Analytics, with configurable rules and per-endpoint exceptions |
| Finding the right console page or pipeline to act is tribal knowledge | **Action links** from each row to where the change is made |
| Integrating a plugin is a week of reading and trial and error | **Agent-ready integration**: a playbook, schemas and CI templates that an agent in your company follows |

## Architecture

![Architecture: the Backstage frontend plugin, the backend plugin on the New Backend System, Apigee X management and Analytics APIs, the adopter CI that produces spaces.json and the desired state](docs/diagrams/architecture.svg)

<!-- Source: docs/diagrams/architecture.json → `python3 .harness/scripts/diagrams-render.py` → .svg and .excalidraw
     (scene editable on excalidraw.com). Commit the three files together. -->

## Repository structure

The target structure. `[x]` exists today, `[ ]` is planned: the code is built in lots ([docs/LOTS.md](docs/LOTS.md)).

```text
backstage-apigeeX-explorer/
├── README.md                              [x] this file
├── HOW_TO_INTEGRATE.md                    [x] integration playbook for humans and agents (skeleton, filled lot by lot)
├── AGENTS.md  CLAUDE.md  .cursorrules     [x] rules for coding agents
├── LICENSE  NOTICE                        [x] Apache-2.0
├── schemas/                               [ ] JSON Schemas (draft 2020-12)
│   ├── spaces.schema.json                 [ ] Spaces grouping
│   └── desired-state.schema.json          [ ] desired state produced by the adopter's CI
├── templates/                             [ ] files an adopter copies
│   ├── github-actions/
│   │   ├── sync-spaces.yml                [ ] publishes spaces.json
│   │   └── export-iac-state.yml           [ ] exports the desired state
│   └── app-config.example.yaml            [ ] Backstage configuration
├── plugins/
│   ├── apigee-explorer/                   [ ] frontend plugin
│   └── apigee-explorer-backend/           [ ] backend plugin (New Backend System)
├── docs/
│   ├── iam-permissions.md                 [ ] least-privilege IAM for Apigee and Analytics
│   ├── LOTS.md                            [x] the plan, lot by lot
│   ├── adr/                               [x] architecture decisions
│   └── diagrams/                          [x] architecture diagram
└── .harness/  .claude/  scripts/  .github/  [x] Belayline harness, checks and CI
```

## Progress

<!-- Kept up to date by `/readme-update` at the end of each lot: one line per lot, state re-read from the issues. -->
<!-- harness:begin progress -->
| Lot | Scope | State | Issue / PR |
|---|---|---|---|
| LOT-000 | Governance and agent-ready scaffolding (placeholder row, to be replaced) | 🔵 in progress | #… |
<!-- harness:end progress -->

States: ⚪ to do · 🔵 in progress · 🟠 in review · 🔴 blocked · 🟢 shipped.

## Quick start

**Not yet released.** There is nothing to install: the plugin packages do not exist yet, and nothing is published to
npm. When the first lot ships, the exact commands will appear here and in [HOW_TO_INTEGRATE.md](HOW_TO_INTEGRATE.md).

What you can do today:

```bash
git clone https://github.com/francoisgn/backstage-apigeeX-explorer.git
cd backstage-apigeeX-explorer
bash scripts/local-check.sh        # the repository checks, the same as CI
```

## For coding agents

If you are an agent in **your company's** Backstage repository, read [AGENTS.md](AGENTS.md) and follow
[HOW_TO_INTEGRATE.md](HOW_TO_INTEGRATE.md): inspect the infrastructure, produce `spaces.json`, generate the CI
jobs from the templates, grant read-only IAM, configure Backstage, verify, then report upstream. Ask the operator when a step says so. If you change this plugin
in a fork, open a "Fork change" issue here: the rule is in [AGENTS.md](AGENTS.md) › Working in a fork. If you work
**in this repository**, [CONTRIBUTING.md](CONTRIBUTING.md) and the lots of [docs/LOTS.md](docs/LOTS.md) apply, with
the [Belayline](https://github.com/francoisgn/belayline-agentic-harness) method vendored in `.harness/`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): an issue first, a branch, `bash scripts/local-check.sh`, a draft PR and a
review by a model or person other than the author. Architecture decisions are recorded in
[docs/adr/README.md](docs/adr/README.md). Security flaws go through [SECURITY.md](SECURITY.md), never a public issue.
Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[Apache License 2.0](LICENSE); see [NOTICE](NOTICE). The vendored harness in `.harness/` keeps its own MIT licence
([.harness/LICENSE](.harness/LICENSE)).
