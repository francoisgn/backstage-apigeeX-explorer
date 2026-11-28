# 0004 — Drift and dormancy engines: pure functions over normalised snapshots

**Status:** Proposed — 2026-11-28 (the operator accepts)

## Context

Two verdicts carry the value of the product and the risk of being wrong: "this differs from the IaC" and "this is
dead, clean it up". A wrong "dormant" on a quarterly batch API, or a wrong "unmanaged" on something the IaC simply
does not cover, destroys trust in the tool. These rules must be testable exhaustively, without Backstage, GCP or a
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

5. **Drift** `computeDrift(desired, observed, { now, maxDesiredAgeHours }) → DriftReport`.
   - `desired` declares its **coverage**: which environments and which resource kinds (`proxies`, `sharedFlows`,
     `targetServers`, `keyValueMaps`) the IaC is authoritative for. Outside the coverage the verdict is `unknown`,
     never `unmanaged`.
   - Findings, per resource and environment:

     | Kind | Meaning |
     |---|---|
     | `in-sync` | declared and observed, compared attributes equal |
     | `missing` | declared, not observed |
     | `unmanaged` | observed, not declared, inside the coverage |
     | `changed` | both present, an attribute differs (for a proxy: the deployed revision when the desired state gives one; for a target server: the attributes both sides give) |
     | `unknown` | outside the coverage; desired state absent, invalid, or older than `maxDesiredAgeHours`; or the observed snapshot is partial (`inventory-incomplete`, ADR 0003 §9) and the resource was not observed |

   - Every finding carries `kind`, `resourceType`, `name`, `environment`, `expected`, `actual`, and the `sourceUrl`
     of the declaration when the desired state gives one (action link "IaC source").
   - A stale or invalid desired state never produces `unmanaged` or `missing`: the whole report is `unknown` with the
     reason.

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
             windowDaysOverride: 90      # optional, applied to the remaining rules
     ```

   - Result status: the matching rule id, or `active`, or `exempt` (an exception removed every matching rule; the
     exception and the rule it silenced are kept in the verdict), or `unknown`.
   - **`unknown`, never dormant, when data is missing**: Analytics unavailable or failing for the environment, usage
     run older than the configured tolerance, or history shorter than the rule window combined with no last-seen
     date. A partial inventory (ADR 0003 §9) does not change a verdict by itself, but every list of candidates
     carries the `inventory-incomplete` warning, since proxies may be missing from it. Each verdict states its `dataCoverageDays`.
   - **Exceptions** are declared per proxy as `lifecycleException: "<class>"` in `spaces.json`, or with the
     annotation `apigee.googleapis.com/lifecycle-exception` on the entity (ADR 0005); `spaces.json` wins on conflict.
     A class not defined in `exceptions` is a configuration warning and exempts nothing. An exception may carry
     `expiresAt`; once expired it no longer applies and the verdict says so.
   - Configuration is validated at start-up (window over 90, duplicate rule id, unknown rule in `skipRules`): the
     backend refuses to start the usage collector with a precise message, the rest of the plugin keeps working.

7. **Tests** are table-driven, written first, and include property checks: adding an exception never makes a
   verdict worse; a proxy outside the coverage never yields `unmanaged`; with no usage data no proxy is `dead`.
   The synthetic organisation in `fixtures/` contains one case per finding and status.

## Consequences

- The verdicts can be reproduced from stored inputs: a user who disputes "dead" gets the windows, the rule and the
  data coverage that led to it.
- The same engine runs in the backend, in tests and, later, in a CLI report, with identical results.
- New rule types mean a contract change of the configuration (`config.d.ts`) and of the engine: deliberate friction.
- The plugin never deletes or undeploys anything: "clean up" is a report and action links.

## Open questions

- **Endpoint granularity** (operator): the brief says "per proxy/endpoint". 0.1.0 proposes the proxy per environment.
  Going down to base path or path suffix needs a decision on cardinality (path parameters) and on the definition of
  an endpoint (conditional flows live in the proxy bundle, which this plugin does not download).
- Which target-server attributes are compared (`host`, `port`, TLS, enabled): fixed in LOT-004 from the
  [TargetServer reference](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.targetservers)
  and what IaC tools can export.
