# Fixtures

Recorded-style responses of a **synthetic, generic Apigee X organisation**, shared by the engine tests, the client tests
(LOT-007) and the demo mode (LOT-038). Nothing here comes from a real platform: organisation `my-org`, environments
`env-dev`, `env-test` and `env-prod`, proxies named after a made-up shop (`orders-api`, `payments-api`, ...), hosts under
`*.example` (RFC 2606). Placeholders only (ADR 0007, `docs/DECISIONS.md` › `repo.genericity`).

The fixtures are **raw Apigee API responses**, not plugin contracts: the `spaces` and `desired-state` contracts are
LOT-004 (`schemas/`), and nothing here changes them.

## Layout

```text
fixtures/apigee/
  dataset.json              the index: `now`, every raw file with the request it answers, the cases, the variants
  raw/organizations/my-org/ one JSON file per recorded response, at the path of its request
  raw/variants/             responses that replace one of the above in a variant (a partial inventory)
  expected/
    snapshot.json           the expected normalised `ObservedSnapshot` (`src/model/types.ts`)
    usage-series.json       the expected `UsageSeries` and the state of each Analytics run
    usage.json              expected window totals, last call date and verdict per proxy and environment
    declared.json           what the adopter's IaC intends (dataset-internal form, see below)
    drift.json              the expected finding of every observed or declared item
```

`dataset.json` lists each raw file with `kind` (which response schema applies) and `request` (`GET`, path, query). **A
raw file that is not listed, or a listed file that is missing, fails the self-test.**

## The self-test

`plugins/apigee-explorer-common/src/model/fixtures.test.ts` (run by `yarn test`) checks that:

- every raw response parses with the strict schemas of `src/model/rawSchemas.ts`, written from the reference pages
  below; **a field the reference does not document is an error**, and the message names the file and the JSON path;
- every request is a `GET` under `/v1/organizations/my-org`, never reads KVM entries, never names the dimensions
  `proxy_pathsuffix` or `proxy_basepath` (ADR 0004 section 2), and every `stats` request spans at most 92 days
  (ADR 0003 section 3);
- all dates are relative to `dataset.now` (nothing is after it, every usage bucket is inside the 92-day range), and the
  test gives the same result under two different wall clocks;
- no value looks like a secret, an e-mail address or a host outside `example`, `example.com` or `example.org`;
- the expected snapshot and usage series equal what the raw responses normalise to (`src/model/normalize.ts`), the
  partial-inventory variant is detected, the window totals follow from the daily buckets, each verdict is re-derived
  from the rules of ADR 0004 section 6, and each drift finding is re-derived from the two sides;
- the index has at least one case for every finding kind and dormancy status of ADR 0004, and each case is found in
  the expected results.

## Conventions

- **`now`** is `dataset.now` (`2026-11-30T12:00:00.000Z`). A window of N days is the N UTC dates ending with the date of
  `now` (the current day is partial). Never read the wall clock when using these fixtures.
- **Usage buckets** are the `stats` response of `apiproxy` with `timeUnit=day`,
  `select=sum(message_count),sum(is_error)` (ADR 0003 section 3), one query per environment. A day with no traffic has
  **no bucket**, and a proxy with no traffic in the range is **absent** (see "Unverified").
- **Data coverage** is the number of consecutive days collected, ending at `now`: 92 in `env-prod`, 20 in `env-dev`
  (collection started recently), 0 in `env-test` (its Analytics run failed: verdict `unknown`, no raw file, the error
  body of an unavailable API is not recorded).
- **The rules** behind the expected verdicts (`dataset.illustrativeConfig`) are the illustration of ADR 0004
  section 6: `dead` (90 days, no request, deployed at least 90 days), `dormant` (30 days), `failing` (7 days, at least
  100 requests, error rate 0.5 or more, `env-prod` only), exception class `batch` skipping `dormant`. An adopter
  configures its own; no rule is built in.
- **`expected/declared.json`** is the desired state in a neutral form that carries exactly the attributes of ADR 0004
  section 5, with the property names of ADR 0002 section 8. **It is not the `desired-state` contract**: its header
  (`generator`, `source`, `coverage`) is omitted because the ADR does not give those shapes. LOT-004 owns the contract;
  once it is merged, a follow-up converts this file and validates it against `schemas/desired-state.schema.json`.

## Cast of proxies

40 proxies in `apis.list`; 14 are the cast below, 26 filler proxies (`customers-api`, ...) are deployed in the three
environments (a few not in production), in sync with the declared state and active where there is Analytics data.

| Proxy | Where | Case it exhibits |
|---|---|---|
| `orders-api` | dev, test, prod | `in-sync`; `active` in prod (steady traffic) and in dev (evidence in the 20 covered days); `unknown` in test (Analytics failed); has a proxy-scope KVM and a revision with `sharedFlows` and `targetServers` |
| `payments-api` | dev, test, prod | `changed` in prod: declared revision 3, observed 4; proxy-scope KVM `payments-limits` not declared (`unmanaged`) |
| `inventory-api` | dev, test | `missing` in prod (declared there, deployed nowhere in prod); in the `partial-inventory` variant `apis.list` omits it and the finding is `unknown` |
| `shipping-api` | prod | `unmanaged`: deployed, never declared |
| `legacy-orders-api` | prod | `dead`: no bucket in 92 days, deployed 400 days, last seen persisted on 2026-02-11 (outside the window) |
| `partner-sync-api` | prod | `dormant`: no traffic for 30 days, traffic earlier in the 90-day window |
| `quarterly-reports-api` | prod | `exempt`: would be `dormant`, exception class `batch` skips that rule |
| `retired-reports-api` | prod | `dormant`: the `batch` exception expired 29 days before `now` and no longer applies |
| `flaky-api` | prod | `failing`: last 7 days over 100 requests with an error rate of 0.5 or more |
| `new-api` | prod | `active` with no traffic: deployed 10 days, inside the grace period (`minDeployedDays`) |
| `undeployed-api` | nowhere | listed by `apis.list`, deployed nowhere: every matrix cell is `absent` |
| `sandbox-api` | dev | `excluded`: matches the exclusion in `dataset.illustrativeConfig.driftExclusions`, which carries a reason |
| `internal-tools-api` | dev, test | `unknown` in dev: 20 covered days cannot decide the 90-day rule; `unknown` in test (Analytics failed) |
| `tracking-api` | dev, test, prod | declared without `revision` in dev: `in-sync` with `revision` under `notDeclared` |

Other resources: shared flows `common-auth` (all environments, also attached as the `PreProxyFlowHook` of `env-prod`),
`audit-log`, `rate-guard`, `dev-debug`, `trace-tail`, `unused-flow` (deployed nowhere), `error-handler` (`changed` in
prod), `cors-policy` (`unmanaged`), plus `legacy-auth-flow` declared and deployed nowhere (`missing`). Target servers
cover a changed host, two changed attributes at once, a protocol list in another order, a changed `tls.enabled`, a
fully declared TLS configuration (`in-sync`), a missing and an unmanaged server, a `GRPC_TARGET` protocol, and one
response without `isEnabled`, `protocol` or `sSLInfo`. The four flow hook points of each environment are recorded, with
one shared flow attached in each (`in-sync`, `missing`, `changed` and `unmanaged` cases). KVM names exist at
organisation, environment and proxy scope (names only, never entries).

The full list of cases (id, finding or status, environment, proxy, note) is `cases` in `dataset.json`; variants
(`partial-inventory`, `desired-state-stale`, `desired-state-invalid`, `desired-state-absent`) are `variants`.

## Sources: reference pages per response

All pages are under `https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/`; a page is cited by
its path after that prefix. Where the reference page does not show the response schema, the **REST API definition** it
is generated from, `https://apigee.googleapis.com/$discovery/rest?version=v1` (revision 20261112, read 2026-11-30), is
the source, named "definition" below. "ADR" is a measurement recorded in ADR 0003 or 0004.

| Kind (`dataset.json`) | Request | Fields used | Source |
|---|---|---|---|
| `environments.list` | `organizations.environments.list` | JSON array of environment names | `organizations.environments/list` (response `ListValue`); element type: see "Unverified" |
| `apis.list` | `organizations.apis.list` with `includeRevisions`, `includeMetaData` | `proxies[]`: `name`, `revision[]`, `latestRevisionId`, `metaData.createdAt`, `metaData.lastModifiedAt`, `readOnly`, `apiProxyType` | `organizations.apis/list` (`ListApiProxiesResponse`), `organizations.apis` (`ApiProxy`); `EntityMetadata`: definition |
| `sharedflows.list` | `organizations.sharedflows.list` | `sharedFlows[]`: `name`, `revision[]`, `latestRevisionId`, `metaData.createdAt`, `metaData.lastModifiedAt` | `organizations.sharedflows/list`; `SharedFlow`: definition |
| `deployments.list` | `organizations.deployments.list`, without and with `sharedFlows=true` | `deployments[]`: `environment`, `apiProxy`, `revision`, `deployStartTime` (epoch milliseconds as an int64 string), `proxyDeploymentType` | `organizations.deployments/list` (parameters); `ListDeploymentsResponse` and `Deployment`: definition; observed shape: ADR 0003, M7 |
| `apis.revisions.get` | `organizations.apis.revisions.get` | `name`, `revision`, `displayName`, `createdAt`, `lastModifiedAt`, `basepaths[]`, `policies[]`, `sharedFlows[]`, `targetServers[]`, `type` | `organizations.apis.revisions` (`ApiProxyRevision`) |
| `keyvaluemaps.list` | `organizations.keyvaluemaps.list`, `organizations.environments.keyvaluemaps.list`, `organizations.apis.keyvaluemaps.list` | JSON array of map names | `organizations.environments.keyvaluemaps/list` (`ListValue`); the three scopes: ADR 0003 table; element type: see "Unverified" |
| `targetservers.list` | `organizations.environments.targetservers.list` | JSON array of names | `organizations.environments.targetservers/list` ("as a JSON array", `ListValue`) |
| `targetservers.get` | `organizations.environments.targetservers.get` | `name`, `host`, `port`, `isEnabled`, `protocol`, `sSLInfo` with `enabled`, `clientAuthEnabled`, `keyStore`, `keyAlias`, `trustStore`, `ignoreValidationErrors`, `protocols[]`, `ciphers[]`, `commonName.value`, `commonName.wildcardMatch`, `enforce` | `organizations.environments.targetservers` (`TargetServer`, `TlsInfo`, `CommonName`, `Protocol`) |
| `flowhooks.list` | `organizations.environments.flowhooks.list` | the four hook point names, which the page states it "always returns" | `organizations.environments.flowhooks/list`; ADR 0003, M7 |
| `flowhooks.get` | `organizations.environments.flowhooks.get` | `flowHookPoint`, `continueOnError`, `sharedFlow` (absent when nothing is attached) | `organizations.environments.flowhooks` (`FlowHook`); ADR 0003, M7 |
| `stats.get` | `organizations.environments.stats.get`, dimension `apiproxy` | `environments[].name`, `dimensions[].name`, `dimensions[].individualNames[]`, `dimensions[].metrics[]` with `name` and `values[]` of `{ timestamp, value }` | `organizations.environments.stats` (`Stats`, `EnvironmentStats`, `DimensionMetric`, `Metric`) and `organizations.environments.stats/get` (query parameters, `timeRange` example `04/15/2017 00:00~05/15/2017 23:59`); `Metric` value formats: definition |

Metric names `sum(message_count)` and `sum(is_error)` are those of ADR 0003 section 3; the Analytics reference is
`https://docs.cloud.google.com/apigee/docs/api-platform/analytics/analytics-reference`.

## Unverified

What neither the reference pages, the definition nor the ADRs state. The fixtures take the most conservative reading
below; each item is to be checked by LOT-007 against a recorded real response (names anonymised) before the client
relies on it.

1. **Elements of the `ListValue` responses** (`environments.list`, `targetservers.list`, the three `keyvaluemaps.list`):
   the pages say `ListValue` or "a JSON array" and type no element. The fixtures use name strings, as ADR 0003 records
   for `flowhooks.list` only.
2. **`apis.revisions.get`**: the method's response type in the definition is `HttpBody`; the fixtures take the JSON body
   to be the `ApiProxyRevision` of the resource page. Which fields of it are filled is not documented: the fixtures
   fill `sharedFlows[]` and `targetServers[]` for two proxies only, as the reference says they are not always present.
3. **Shared-flow deployments**: `Deployment` has no shared-flow field, so the fixtures put the shared flow name in
   `apiProxy` and omit `proxyDeploymentType`. ADR 0003 records only that the two kinds are told apart by which call
   returned the item.
4. **`proxyDeploymentType`**: the definition says a proxy revision is `EXTENSIBLE` when it uses extensible policies or
   its environment has a flow hook configured; every fixture environment has one attached, so every proxy deployment is
   `EXTENSIBLE`. The values seen live are not recorded.
5. **Analytics buckets**: whether a day without traffic is returned as `"0.0"` or omitted, whether a proxy without any
   traffic appears with empty buckets or not at all, and the alignment of the `timestamp` of a day bucket (the fixtures
   use UTC midnight; the `tzo` parameter is not sent) are not documented. The fixtures omit empty days and silent
   proxies, so a normaliser must also accept zero buckets. The response `metaData` is omitted.
6. **Error bodies**: the HTTP 400 for a range over 92 days (ADR 0003) and the failure of Analytics on a Pay-as-you-go
   organisation without the add-on have no recorded body; the pages read give none. The "Analytics unavailable" case
   is a run status in `expected/usage-series.json`, with no raw file.
7. **Presence of optional target server fields** (`isEnabled`, `protocol`, `sSLInfo`) in a real `targetservers.get`
   response: only `legacy-backend` omits them, to exercise the optional path.
8. **Proxy-scope KVMs in drift**: ADR 0004 section 5 names three KVM scopes and ADR 0002 section 8 places the proxy
   scope under each environment's `proxies[]`; the fixtures compare a proxy's KVM names once per environment where the
   proxy is declared and deployed. Whether that is the intended identity is for LOT-004 and LOT-018 to confirm.
9. **Not covered**: native Apigee Spaces (`ApiProxy.space`, `organizations.spaces.list`, ADR 0005, LOT-040), a chunked
   backfill over more than 92 days (a single request per environment is recorded), pagination of `stats`
   (`limit` and `offset`: one page), and Apigee hybrid.

No fixture contains a field outside the reference or the definition, and none was added without a source; the schemas
reject one.
