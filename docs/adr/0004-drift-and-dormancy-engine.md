# 0004 — Drift and dormancy engines: pure functions over normalised snapshots

**Status:** Proposed — 2026-11-28 (the operator accepts)

## Context

Two verdicts carry the value of the product and the risk of being wrong: "this differs from the IaC" and "this is
dead, clean it up". A wrong "dormant" on a quarterly batch API destroys trust in the tool; a gap between the IaC
and what runs that is not shown defeats its purpose (operator decision `drift.policy`: every gap is a deviation). These rules must be testable exhaustively, without Backstage, GCP or a
clock.

Inputs available (ADR 0003): the observed snapshot (deployments with revision per environment, shared flows, target
servers, KVM names), daily `message_count` and `is_error` sums per proxy and environment over at most 92 days
([Limits](https://docs.cloud.google.com/apigee/docs/api-platform/reference/limits),
[Analytics reference](https://docs.cloud.google.com/apigee/docs/api-platform/analytics/analytics-reference)), a
persisted last-seen date, and the two adopter documents (ADR 0002). The harness asks that "all testable logic goes
into the engine" (`.harness/docs/ESSENTIALS.md`).

## Options

1. **Logic in the collectors and routes.** Fewer files; every rule test needs HTTP mocks, a database and fake
   timers. Rejected.
2. **Logic in SQL** over the snapshot tables. Fast, but tied to the database engine (SQLite in development,
   PostgreSQL in production) and hard to test rule by rule. Rejected.
3. **A rule DSL or expression language in `app-config.yaml`.** Flexible, but a language to specify, secure and
   document, for rules that are thresholds over windows. Rejected for 0.1.0.
4. **Pure functions in `-common`, declarative threshold rules** (chosen).

## Decision

1. The engines live in `plugins/apigee-explorer-common/src/engine/`. They are **pure**: no I/O, no `Date.now()`
   (the evaluation instant `now` is an argument), no logging, deterministic output order. They import only the
   contract types.

2. **Unit of analysis in 0.1.0: the API proxy per environment** `(organization, environment, proxy)`. Base path and
   path-suffix granularity (`proxy_basepath`, `proxy_pathsuffix` dimensions) is deferred (Open questions).

3. **Spaces resolver** `resolveSpaces(spaces, proxyNames, annotations) → { bySpace, unassigned, conflicts }`.
   Explicit proxy names win over `proxyPatterns`; a proxy matched by the patterns of two Spaces, or named in two
   Spaces, is a `conflict` (reported, non-fatal, assigned to neither); a proxy matched by nothing goes to
   `unassigned`. This is the single place where a double assignment is handled: the contract parser accepts such a
   document (ADR 0002 §7).

4. **Matrix builder** `buildMatrix(snapshot, environments) → MatrixRow[]`: one row per proxy, one cell per
   configured environment (`deployed` with revision and deploy time, or `absent`), plus per-environment resources.
   The order of `environments` in the configuration is the order of the columns.

5. **Drift** `computeDrift(desired, observed, { now, maxDesiredAgeHours, exclusions }) → DriftReport`, under the
   operator's standing decision `drift.policy` (`docs/DECISIONS.md`): **Apigee X is the truth of what runs; the
   desired state is compared to it and the slightest gap on any compared attribute is a deviation.** No tolerance,
   no silent ignore.
   - **Compared attributes** (the complete list; it is also the content of the desired-state contract, ADR 0002).
     All comparisons are exact: case-sensitive, no trimming, no default-value equivalence.

     | Resource (per environment unless said) | Identity | Compared attributes |
     |---|---|---|
     | API proxy deployment | proxy name | presence; `revision` |
     | Shared-flow deployment | shared flow name | presence; `revision` |
     | Target server | name | presence; `host`, `port`, `enabled`, `protocol`, `tls.enabled`, `tls.clientAuthEnabled`, `tls.ignoreValidationErrors`, `tls.enforce`, `tls.protocols`, `tls.ciphers`, `tls.keyStore`, `tls.keyAlias`, `tls.trustStore`, `tls.commonName.value`, `tls.commonName.wildcardMatch` |
     | Flow hook | hook point (`PreProxyFlowHook`, `PostProxyFlowHook`, `PreTargetFlowHook`, `PostTargetFlowHook`) | attached shared flow (or none) |
     | Key value map (names only; environment, organisation and proxy scope) | scope + name | presence |

     Sources of the observed side:
     [TargetServer and TlsInfo](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.targetservers)
     (`host`, `port`, `isEnabled`, `protocol`, `sSLInfo.enabled`, `sSLInfo.clientAuthEnabled`,
     `sSLInfo.ignoreValidationErrors`, `sSLInfo.enforce`, `sSLInfo.protocols[]`, `sSLInfo.ciphers[]`,
     `sSLInfo.keyStore`, `sSLInfo.keyAlias`, `sSLInfo.trustStore`, `sSLInfo.commonName.value`,
     `sSLInfo.commonName.wildcardMatch`; the two lists are compared element by element, order included),
     [FlowHook](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.flowhooks)
     (`flowHookPoint`, `sharedFlow`), deployments and KVM lists (ADR 0003). KVM entries and the content of keystores
     and truststores (keys, certificates) are never read and therefore not compared: `keyStore`, `keyAlias` and
     `trustStore` are the resource identifiers (strings) the target server refers to, `commonName.value` the
     expected certificate common name (a string) and `commonName.wildcardMatch` a boolean (whether that name is
     matched as a wildcard), as `TlsInfo` and `CommonName` define them.
   - **Findings**, per resource and environment. The first three are **deviations**:

     | Kind | Deviation | Meaning |
     |---|---|---|
     | `missing` | yes | declared in the IaC, not observed in Apigee |
     | `unmanaged` | yes | observed in Apigee, not declared in the IaC: **always**, whether or not the export says it covers that resource kind or environment |
     | `changed` | yes | both present, at least one compared attribute differs; one entry per attribute with `expected` and `actual` |
     | `in-sync` | no | declared and observed, every declared attribute equal |
     | `excluded` | no | matches an explicit exclusion of the configuration; still listed, with the exclusion's reason |
     | `unknown` | no | comparison impossible for this item (see report-level deviations) |

   - **`coverage` in the desired state is metadata of the export only** (what the adopter's job says it exported).
     It is displayed; it never suppresses a finding.
   - **Exclusions exist only as explicit configuration** (`apigeeExplorer.drift.exclusions[]`: resource type,
     optional environment, name or pattern, mandatory `reason`; ADR 0007). An excluded item is reported as
     `excluded`, shown in the UI, and not counted as a deviation. An exclusion that matches nothing is reported as
     unused. There is no other way to silence a finding.
   - **An attribute the document does not declare for an item** (for example a deployment without `revision`)
     cannot be compared: the finding lists it under `notDeclared` and the UI shows it; it is never assumed equal.
   - **Report-level deviations.** When comparison is impossible the pipeline gap is itself a deviation, shown as a
     red banner: `desired-state-stale` (older than `maxDesiredAgeHours`), `desired-state-invalid`,
     `desired-state-absent` (drift is configured and no document could be loaded), `inventory-incomplete`
     (ADR 0003 §9). In the first three cases every item is `unknown`; with an incomplete inventory, observed items
     are compared normally and a declared item that is not observed is `unknown` instead of `missing`.
     Drift that is simply not configured (no desired-state source) is not a deviation: the feature is off and the
     UI says so.
   - Every finding carries `kind`, `resourceType`, `name`, `environment`, the attribute entries, `notDeclared`, and
     the `sourceUrl` of the declaration when the desired state gives one (action link "IaC source"). The report
     carries deviation counts per Space and per environment.
   - **Display rule** (LOT-020): deviations are the default view and sort, with red badges and counts per Space and
     environment; nothing collapses or hides deviations by default.

6. **Dormancy** `classifyUsage(deployments, usage, lastSeen, rules, exceptions, now) → UsageVerdict[]`.
   - Per `(environment, proxy)` it computes, for each configured window (default 7, 30, 90 days): requests, errors,
     error rate = `sum(is_error) / sum(message_count)`, and `lastCallDate` (the last day with traffic in the data or
     the persisted last-seen date).
   - Rules are evaluated in order; the first that matches gives the status. **No rule and no exception class is
     built in** (ADR 0007): with no `rules`, usage is shown and nothing is classified. Rule ids, exception classes
     and environment names are opaque strings chosen by the adopter. Shape in `app-config.yaml` (the values are an
     illustration, as in `templates/app-config.example.yaml`):

     ```yaml
     apigeeExplorer:
       dormancy:
         windows: [7, 30, 90]            # days, each <= 90 (the only built-in default)
         rules:
           - id: dead                    # status name shown in the UI
             windowDays: 90
             maxRequests: 0              # matches when requests <= maxRequests over the window
             minDeployedDays: 90         # grace period: a recent deployment never matches
             severity: high              # info | low | medium | high
           - id: dormant
             windowDays: 30
             maxRequests: 0
             minDeployedDays: 30
             severity: medium
           - id: failing
             windowDays: 7
             minRequests: 100
             minErrorRate: 0.5
             severity: medium
             environments: ["<env-name>"] # optional restriction, names from organizations[].environments
         exceptions:
           batch:                        # value of lifecycleException
             skipRules: [dormant]        # or "all"
             windowDaysOverride: 90      # optional, applied to the remaining rules: can only remove matches
     ```

   - Result status: the matching rule id, or `active`, or `exempt` (an exception removed every matching rule; the
     exception and the rule it silenced are kept in the verdict), or `unknown`.
   - **`unknown`, never dormant, when data is missing**: Analytics unavailable or failing for the environment, usage
     run older than the configured tolerance, or **coverage shorter than the window of a rule that could still
     match**. `dataCoverageDays` is the number of consecutive days, ending at `now`, for which usage data was
     collected (the stored daily buckets); each verdict states it. A rule matches only when its whole window is
     covered (`dataCoverageDays >= windowDays`). With a shorter coverage, a rule is decided only by evidence that it
     cannot match (for a `maxRequests` rule: more requests than `maxRequests` in the covered days; for a rule with
     `maxRequests: 0` only, also a last-seen date inside the window, which proves at least one request but not how
     many); otherwise it is undecided, and since rules are evaluated in order, the verdict is
     `unknown` and names that rule. A persisted last-seen date **older** than the window is never evidence of zero
     traffic over the days not covered: it proves when traffic was last seen, not that nothing came since. A partial
     inventory (ADR 0003 §9) does not change a verdict by itself, but every list of candidates carries the
     `inventory-incomplete` warning, since proxies may be missing from it.
   - **Exceptions** are declared per proxy as `lifecycleException: "<class>"` in `spaces.json`, or with the
     annotation `apigee.googleapis.com/lifecycle-exception` on the entity (ADR 0005); `spaces.json` wins on conflict.
     A class not defined in `exceptions` is a configuration warning and exempts nothing. An exception may carry
     `expiresAt`; once expired it no longer applies and the verdict says so.
   - **An exception can only make a verdict less severe** (severity order: `active` and `exempt`, then `info`,
     `low`, `medium`, `high`; an exception never turns a verdict into `unknown`). `skipRules` removes rules;
     `windowDaysOverride` adds a condition, it never replaces one: a remaining rule matches only if it matches over
     its own window **and** over the override window, and an override window the data does not cover makes the rule
     not match (never `unknown`). If, with the exception applied (`skipRules`, `windowDaysOverride` or both), the
     first matching rule is more severe than the verdict without the exception (a rule id is always more severe than
     `active`, `exempt` or `unknown`), the verdict is `exempt` and names the rule the exception silenced. If, with the
     exception applied, evaluation stops on a rule left undecided by coverage, the verdict stays `unknown` only when
     it was `unknown` without the exception; otherwise (a rule matched before it without the exception) the verdict
     is `exempt` and names the rule the exception silenced, never `unknown`.
   - Configuration is validated at start-up (window over 90, duplicate rule id, unknown rule in `skipRules`): the
     backend refuses to start the usage collector with a precise message, the rest of the plugin keeps working.

7. **Tests** are table-driven, written first, and include property checks: adding an exception never makes a
   verdict more severe (skipped rules and window override alike); every observed resource that is neither declared
   nor excluded yields `unmanaged`; changing one compared attribute yields exactly one `changed` entry; with no
   usage data no proxy is `dead`; with coverage shorter than a zero-traffic rule's window and no traffic seen, the
   verdict is `unknown`, whatever the last-seen date before the window; adding an exception never turns a verdict
   into `unknown`.
   The synthetic organisation in `fixtures/` contains one case per finding and status.

## Consequences

- The verdicts can be reproduced from stored inputs: a user who disputes "dead" gets the windows, the rule and the
  data coverage that led to it.
- The same engine runs in the backend, in tests and, later, in a CLI report, with identical results.
- New rule types mean a contract change of the configuration (`config.d.ts`) and of the engine: deliberate friction.
- The plugin never deletes or undeploys anything: "clean up" is a report and action links.

## Decided after review

- Target-server TLS attributes (`ignoreValidationErrors`, `enforce`, `protocols`, `ciphers`, and the references
  `keyStore`, `keyAlias`, `trustStore`, `commonName`) are compared in 0.1.0,
  per `drift.policy` (docs/DECISIONS.md: the slightest gap is a deviation): they are in the table of §5 and in the
  desired-state contract (ADR 0002 §8); LOT-004 and LOT-018 carry them. Like every attribute, one the export omits is
  reported under `notDeclared`.

## Open questions

- **Endpoint granularity** (operator): the brief says "per proxy/endpoint". 0.1.0 proposes the proxy per environment.
  Going down to base path or path suffix needs a decision on cardinality (path parameters) and on the definition of
  an endpoint (conditional flows live in the proxy bundle, which this plugin does not download).
- The response shape and permission of `flowhooks.list` were not read (only the resource fields): LOT-005 / LOT-027.
