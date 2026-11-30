# Operator decisions

The operator's **standing** decisions, read by every agent before it acts. Only rows `in force` bind. A decision
given in a comment or in chat is not one until it is recorded here: the agent that receives it adds the row in its
next commit, quotes the source (link, date), and until then says "recorded: not yet". A new decision that contradicts
one in force names it: the old row becomes `replaced by <date>` (a freeze that ends: `lifted <date>`), so a scope key
has at most one row `in force` (`.harness/scripts/decisions-check.py`, run by the docs job; delete this file to switch the
rule off).

Newest first. Scope key: short and stable (`children.max`, `merge.policy`). One sentence per decision. Status:
`in force`, `replaced by <date>` or `lifted <date>`. Not here: architecture decisions (`docs/adr/`) and one-off
answers that are not standing rules.

| Date | Scope key | Decision | Source | Status |
|---|---|---|---|---|
| 2026-11-30 | `catalog.entity-kind` | DEC-4 (#5): the optional EntityProvider emits `Resource` of type `apigee-api-proxy` and is left off when the adopter already has entities for its proxies; the entity card attaches to existing `API` and `Component` entities through an annotation key that is configurable (default `apigee.googleapis.com/proxy-name`). | Operator, chat 2026-11-30, after the first-use-case measurements (M4); ADR 0005 | in force |
| 2026-11-30 | `spaces.native-source` | Native Apigee Spaces become an optional source of Spaces: off by default, ranked below `spaces.json`, able to supply the default owner; a new lot (LOT-040) after M1, 0.1.0 unchanged. Answers DEC-3 (#4). | Operator, chat 2026-11-30, after the first-use-case measurements (M3); ADR 0005 | in force |
| 2026-11-28 | `design.validation` | No irreversible choice (public contract, entity identity, annotation in use, published package) is made before the design is checked against the production data of the first real use case; ADRs 0002 to 0007 stay Proposed and the lots that would fix a contract or an identity are frozen until the measurements of `docs/FIRST-USE-CASE.md` are in. | Operator, chat 2026-11-28 | lifted 2026-11-30 |
| 2026-11-28 | `repo.genericity` | The repository is immutable for adopters: no company-specific value, no hard-coded setting (project, org, env, host, URL, account, name), no leak of a company name or settings; everything is a variable with a neutral default or a placeholder, adopters override it through their own YAML (`app-config`, overlay files) and operate it in GitOps. | Operator, chat 2026-11-28 | in force |
| 2026-11-28 | `drift.policy` | Apigee X in GCP is the source of truth of what runs; the IaC (Terraform…) desired state is compared to it and the slightest gap on any compared attribute is a deviation shown prominently: no tolerance, no silent ignore; whatever Apigee holds that the IaC does not declare is `unmanaged`, even outside the declared coverage; an exclusion only exists as an explicit, visible configuration entry. | Operator, chat 2026-11-28 | in force |
| 2026-11-28 | `refresh.trigger` | 0.1.0 ships a "refresh now": the adopter's CI calls the backend after publishing a desired state (and an operator can trigger it from the UI); scheduled pull stays the baseline, the refresh is authenticated, permission-guarded, rate-limited and read-only towards Apigee. | Operator, chat 2026-11-28 | in force |
| 2026-11-28 | `deploy.reference` | Reference deployment, documented and tested first (never hard-coded, per `repo.genericity`): Backstage runs on Google Cloud with Google / Workspace federated sign-in; the backend reaches Apigee with its runtime identity (ADC, no key); GitHub Actions reach Google Cloud through Workload Identity Federation (OIDC, no long-lived key), and call "refresh now" with a short-lived federated token, no static secret. Other setups stay possible through configuration. | Operator, chat 2026-11-28 | in force |
| 2026-11-28 | `agents.privileges` | The orchestrator and the sub-agents it starts share the same privileges: each may push its own `<type>/<short-name>` lot branch and open a draft PR for it; protected branches, merges, releases and repository settings stay operator-confirmed. | Operator, chat 2026-11-28 | in force |
| 2026-11-28 | `review.coderabbit` | Agents request a CodeRabbit review with a `@coderabbitai review` comment when it is relevant (a PR moved to Ready, or a new head after a review round), since CodeRabbit does not review this repository automatically; `.harness/config.json` › `coderabbit.agent_requests_review` is `true`. | Operator, chat 2026-11-28 | in force |
