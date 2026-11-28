# 0003 — Apigee data access: Management API v1 + `stats` API, ADC, read-only, scheduled snapshots in the Backstage database

**Status:** Proposed — 2026-11-28 (the operator accepts)

## Context

The backend needs, for several environments and hundreds of proxies: what is deployed where (revision), which
shared flows, target servers and key value maps exist, and how much traffic each proxy received.

Facts (all read 2026-11-28).

**Management API.** Service endpoint `https://apigee.googleapis.com`, OAuth scope
`https://www.googleapis.com/auth/cloud-platform`
([REST reference](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest),
[organizations.deployments.list](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.deployments/list)).
Methods the plugin uses, all `GET`:

| Need | Method | Path |
|---|---|---|
| Environments | `organizations.environments.list` | `/v1/{parent=organizations/*}/environments` |
| Proxies (+ revisions, metadata, `space`) | `organizations.apis.list` (`includeRevisions`, `includeMetaData`, `space`) | `/v1/{parent=organizations/*}/apis` |
| Proxy revision metadata (`basepaths`, `sharedFlows`, `targetServers`, `targets`) | `organizations.apis.revisions.get` | `/v1/{name=organizations/*/apis/*/revisions/*}` |
| Deployments, whole organisation | `organizations.deployments.list` (`sharedFlows=true` for shared flows) | `/v1/{parent=organizations/*}/deployments` |
| Deployments, one environment | `organizations.environments.deployments.list` (`sharedFlows`) | `/v1/{parent=organizations/*/environments/*}/deployments` |
| Shared flows | `organizations.sharedflows.list` | `/v1/{parent=organizations/*}/sharedflows` |
| Target servers (`host`, `port`, `isEnabled`, `protocol`, `sSLInfo`) | `organizations.environments.targetservers.list` / `.get` | `/v1/{parent=organizations/*/environments/*}/targetservers` |
| Flow hooks (`flowHookPoint`, `sharedFlow`) | `organizations.environments.flowhooks.list` | path not shown on the page read (Open questions) |
| KVM **names** (organisation, environment and proxy scope) | `organizations.keyvaluemaps.list`, `organizations.environments.keyvaluemaps.list`, `organizations.apis.keyvaluemaps.list` | `/v1/{parent=organizations/*}/keyvaluemaps`, `/v1/{parent=organizations/*/environments/*}/keyvaluemaps`, `/v1/{parent=organizations/*/apis/*}/keyvaluemaps` |
| Native Apigee Spaces (optional, ADR 0005) | `organizations.spaces.list` | `/v1/{parent=organizations/*}/spaces` |

Sources: the REST reference above;
[organizations.apis.list](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.apis/list)
(no pagination parameters documented; it warns that when the `space` attribute is set the response "may not
return all resources");
[ApiProxy](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.apis);
[ApiProxyRevision](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.apis.revisions)
(the page says `proxyEndpoints`, `targetEndpoints` and `targetServers` are "usually present only" for proxies
created in the UI);
[environments.deployments.list](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.deployments/list);
[TargetServer](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.targetservers);
[FlowHook](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.flowhooks);
[organizations.apis.keyvaluemaps.list](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.apis.keyvaluemaps/list)
("Lists key value maps in an API proxy", permission `apigee.keyvaluemaps.list`).

**Analytics.** `GET /v1/{name=organizations/*/environments/*/stats/**}` with `select`, `timeRange`, `timeUnit`
(`second` … `month`), `filter`, `sortby`, `limit`, `offset`; permission `apigee.environments.getStats`
([stats.get](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.environments.stats/get)).
Metrics `message_count`, `is_error`, `policy_error`, `target_error` (aggregation `sum`); dimensions `apiproxy`,
`proxy_basepath`, `proxy_pathsuffix`, `apiproxy_revision`
([Analytics reference](https://docs.cloud.google.com/apigee/docs/api-platform/analytics/analytics-reference)).
Data can take "up to 10 minutes" to appear; Pay-as-you-go organisations "must enable the Apigee API Analytics
add-on" to use the API
([Using the metrics API](https://docs.cloud.google.com/apigee/docs/api-platform/analytics/use-analytics-api-measure-api-program-performance)).

**Limits** ([Limits](https://docs.cloud.google.com/apigee/docs/api-platform/reference/limits)): Management API
calls "6,000 per minute"; "Calls to the Analytics Metrics API: 100 calls per minute"; maximum time range of a
synchronous report "14 days for hybrid and 92 days for Apigee"; asynchronous query API "300 calls per day", 365 days
maximum. The Spaces limitations add: list operations for proxy, product and shared flow endpoints "are limited to 10
queries per second", and an organisation has at most 20 Spaces
([Spaces overview](https://docs.cloud.google.com/apigee/docs/api-platform/system-administration/spaces/apigee-spaces-overview)).

**IAM** ([Apigee roles and permissions](https://docs.cloud.google.com/iam/docs/roles-permissions/apigee)):
`roles/apigee.readOnlyAdmin` ("Viewer of all Apigee resources") holds every permission needed, and also
`apigee.keyvaluemapentries.get` / `.list`, that is, the **values** stored in KVMs.
`roles/apigee.analyticsViewer` holds `apigee.environments.getStats`. Verified method → permission pairs:
`apis.list` → `apigee.proxies.list`; `deployments.list` → `apigee.deployments.list`;
`stats.get` → `apigee.environments.getStats`.

**Authentication.** Application Default Credentials look, in order, at `GOOGLE_APPLICATION_CREDENTIALS` (which may
point to a Workload Identity Federation configuration file), the gcloud ADC file, then the attached service account
through the metadata server
([ADC](https://docs.cloud.google.com/docs/authentication/application-default-credentials)).

**Triggering and external callers.** The scheduler exposes
`POST <pluginBaseURL>/.backstage/scheduler/v1/tasks/<taskId>/trigger`, which "schedules the given task ID for
immediate execution"; the page says nothing about its authorisation
([Scheduler](https://backstage.io/docs/backend-system/core-services/scheduler)). External callers authenticate with
`backend.auth.externalAccess` entries (`type: static` with `options.token` and `options.subject`, or `jwks`), sent
as `Authorization: Bearer <token>`; without `accessRestrictions` such a token has "unlimited access to all
functionality of all plugins"; `accessRestrictions` limit it to a `plugin` and, where permission checks are
enabled, to named `permission`s. A `jwks` entry has `options.url` ("an unauthenticated endpoint that returns the
JWKS"), `issuer`, `algorithm`, `audience` and `subjectPrefix`; the resulting subject is `external:<sub>` (with the
prefix inserted when set). The page describes issuer and audience checks; it does not describe a subject
allow-list, nor state that `exp` is validated
([Service-to-service auth](https://backstage.io/docs/auth/service-to-service-auth)).
GitHub Actions OIDC tokens: issuer `https://token.actions.githubusercontent.com`; `sub` is
`repo:ORG/REPO:ref:refs/heads/BRANCH` or `repo:ORG/REPO:environment:NAME`; the audience defaults to the repository
owner's URL and can be set when the token is requested; the job needs `id-token: write`
([GitHub OIDC reference](https://docs.github.com/en/actions/reference/security/oidc)).

**Reference deployment** (operator decision `deploy.reference`, `docs/DECISIONS.md`): Backstage on Google Cloud,
users signed in with Backstage's Google OAuth provider (Workspace), **no Identity-Aware Proxy**; backend → Apigee
with the runtime identity through ADC; GitHub Actions → Google Cloud with Workload Identity Federation. It is the
first documented and tested path, never hard-coded (ADR 0007).

**Backstage services.** The scheduler runs tasks "distributed through instances"; a global task runs "on one worker
node at a time, without overlaps" ([Scheduler](https://backstage.io/docs/backend-system/core-services/scheduler)).
The database service gives each plugin a Knex client, "scoped per plugin", with migrations run at init; without
`backend.database` configuration it falls back to an in-memory SQLite
([Database](https://backstage.io/docs/backend-system/core-services/database)).

## Options

### Traffic source

1. **Analytics `stats` API** (chosen). Same API, same credential, one extra read permission. One query per
   environment with dimension `apiproxy` and `timeUnit=day` returns the daily traffic of every proxy; 92 days covers
   the 7 / 30 / 90-day windows. Limits: 100 calls per minute, 92 days, needs the Analytics add-on on Pay-as-you-go.
2. **Analytics export to BigQuery.** Exports are on demand, "the `dateRange` value can only span one day", need a
   datastore, roles on the Apigee service agent, and "Apigee Analytics Editor and Apigee Org Administrator" to run
   ([Export data](https://docs.cloud.google.com/apigee/docs/api-platform/analytics/export-data)). It breaks the
   read-only promise and asks the adopter to operate a pipeline. Rejected as a default; possible later behind the
   `UsageSource` interface for adopters who already export.
3. **Cloud Monitoring metrics** (`apigee.googleapis.com/proxy/request_count`). A second API and data model; the
   launch stage, labels and retention of these metrics were not verified (Open questions). Rejected for 0.1.0.
4. **Asynchronous query API.** 365 days of range, but 300 calls per day and a create-poll-download flow. Not needed
   while the rules stop at 90 days. Rejected for 0.1.0.

### Freshness and persistence

1. **Call Apigee on each page view.** A matrix for one Space needs calls for every environment; a few users would
   consume the 100 calls per minute of Analytics. Rejected.
2. **In-memory cache per backend instance.** Lost on restart, duplicated per instance (each instance pays the
   quota), and cannot remember a "last seen" date older than the 92-day query window. Rejected.
3. **Scheduled collectors writing snapshots to the plugin's database** (chosen).

### Credentials

1. **ADC only** (chosen): the runtime identity of the reference deployment (attached service account or workload
   identity on Google Cloud), or Workload Identity Federation elsewhere; no credential in `app-config.yaml`.
2. **Service-account key in config.** A long-lived secret in configuration; rejected. An adopter who must use a key
   file sets `GOOGLE_APPLICATION_CREDENTIALS`, which ADC already honours.
3. **The signed-in user's Google token.** Every user would need Apigee roles and the scheduled collectors could not
   run. Rejected.

## Decision

0. **Nothing about the adopter's platform is in code** (ADR 0007): organisations, environments, schedules, limits
   and the API base URL (`apigeeExplorer.apigee.baseUrl`, default the documented endpoint) are configuration; the
   numbers below are technical defaults.
1. **Read-only by construction.** The client exposes only the `GET` methods of the table above plus `stats.get`.
   It has no generic `request(method, …)`; a test fails if any other verb or path is reachable. It **never** calls a
   KVM entries endpoint: the plugin shows KVM names, never values.
2. **Authentication**: `google-auth-library` with ADC and the `cloud-platform` scope. No credential field exists in
   the plugin configuration.
3. **Traffic**: `stats` API, dimension `apiproxy`, `select=sum(message_count),sum(is_error)`, `timeUnit=day`, range
   = the largest configured window, capped at 90 days; paginated with `limit` / `offset` and an explicit `sortby`.
   Behind an interface `UsageSource` so another source can be added without touching the engine.
4. **Quotas**: a client-side rate limiter per API family, defaults well under the documented limits (Management
   600 per minute, Analytics 30 per minute, both configurable), retries with exponential backoff and jitter on 429
   and 5xx, at most 3 attempts, then the collector run fails and the previous snapshot stays.
5. **Collectors** on `coreServices.scheduler`, scope `global`, with configurable frequency and timeout:
   `inventory` (default every 30 minutes), `usage` (default every 6 hours), `desired-state` (default every 30
   minutes, ADR 0004). Revision metadata is cached by (proxy, revision) and refreshed at most daily.
6. **Persistence**: `coreServices.database`, Knex migrations shipped in the backend package. Tables hold the latest
   snapshot per organisation and environment, the daily usage buckets, a `last_seen` date per (organisation,
   environment, proxy) that survives beyond the 92-day window, and the run log (start, end, status, error, calls
   made). Migrations are forward-only and additive within a major version, so data written by a published version
   stays readable by later ones.
7. **Staleness is visible**: every API response carries `collectedAt` and the status of the last run; the UI shows
   "data from <time>" and a warning when the last run failed.
8. **IAM guidance** (`docs/iam-permissions.md`, LOT-027): a **custom role** limited to the permissions the client
   uses is the recommendation; `roles/apigee.readOnlyAdmin` is documented as the simple alternative with the
   explicit warning that it can read KVM entries. The exact permission list is derived from the methods actually
   called, each with its reference page.
9. **An incomplete inventory is said, not hidden.** Because `apis.list` may omit proxies that belong to a native
   Apigee Space when the identity is not granted at organisation level, the identity **must** be granted at
   project/organisation level (documented in `docs/iam-permissions.md`), and the collector cross-checks: a proxy
   named by a deployment, by `spaces.json` or by the desired state but absent from `apis.list` marks the snapshot
   `coverage: partial` with the list of such proxies. With a partial snapshot the engines answer `unknown`
   (`inventory-incomplete`) where they would otherwise say `missing`, and the UI and `/status` show the warning
   (ADR 0004).
10. **Scope of 0.1.0**: Apigee X. Apigee hybrid is not a target (its synchronous Analytics range is 14 days); the
   client does not refuse it, the dormancy windows are simply capped by what the API returns.
11. **Refresh now** (operator decision `refresh.trigger`; LOT-037, LOT-038). The scheduled pull stays the
    baseline; a refresh only brings the next pull forward.
    - `POST /api/apigee-explorer/refresh?scope=<inventory|spaces|desired-state|usage>[&environment=<name>]`.
      **No request body is accepted** (a non-empty body is a 400): the endpoint never receives state, it triggers a
      re-read from the configured sources. Towards Apigee it runs the same `GET`-only collectors under the same
      rate limiter.
    - Authentication is Backstage's, with **short-lived federated tokens, no static secret on the primary path**:
      1. *Users* (button in the Space tab): the Backstage session of the Google OAuth sign-in.
      2. *CI, primary*: the job's **GitHub Actions OIDC token presented directly to the backend**, validated by a
         `backend.auth.externalAccess` entry of `type: jwks` in the adopter's Backstage configuration (GitHub's
         issuer and JWKS URL, an adopter-specific `audience`, a `subjectPrefix`), with `accessRestrictions` to
         plugin `apigee-explorer` and permission `apigee-explorer.refresh`.
      3. *CI, documented alternative*: a Google-signed ID token obtained through Workload Identity Federation and
         service-account impersonation, validated by a second `jwks` entry (Google's issuer, configurable audience).
      4. *Fallback only*: a `static` external access token, documented with its drawbacks (long-lived secret,
         rotation), never the default of a template.
      5. *Behind Identity-Aware Proxy* (not the reference, not tested): the request must first pass IAP with a
         Google ID token for the IAP audience; a short note in the integration guide, no lot.
    - Authorisation, checked server-side on every call:
      - users: the permission `apigee-explorer.refresh`, distinct from `apigee-explorer.read`, decided by the
        adopter's permission policy; users and groups come from the adopter's own ingestion of their directory
        into the catalog, and no group name exists in this repository;
      - external callers: Backstage's `accessRestrictions`, **and** a subject allow-list enforced by the endpoint
        itself (`apigeeExplorer.refresh.allowedSubjects`, patterns over the `external:…` subject, for example the
        adopter's repository and branch or environment). This second check is mandatory: GitHub's issuer signs
        tokens for every repository on GitHub, and Backstage documents no subject filter on `jwks` entries. With
        an empty allow-list every external caller is refused.
    - This plugin's configuration holds no token, issuer or URL; the trust (issuer, JWKS URL, audience) is
      Backstage configuration in the adopter's repository.
    - Abuse control: a request for a scope (and environment) that is already queued or running is coalesced (same
      run id returned); a request for another scope or environment gets its own run; after a run, a minimum
      interval applies to the same scope and environment, the key used for coalescing
      (`refresh.minIntervalSeconds`, 429 with `Retry-After`); scopes are
      limited by `refresh.allowedScopes` (`usage` is off unless listed, since it spends Analytics quota);
      `refresh.enabled` turns the endpoint off. All are configuration with neutral defaults (ADR 0007).
    - Answer: `202` with a run id; `GET /api/apigee-explorer/runs/<id>` gives `queued | running | succeeded | failed`
      and the error class. With several backend instances a run executes once (trigger through the scheduler or
      the database, never in-memory state).
    - Rejected: exposing the scheduler's built-in trigger endpoint to CI (no documented authorisation model, no
      scope, no debounce, task ids become public API); a webhook that carries the new document (the plugin would
      accept pushed state, against GitOps and the read-only model).

## Consequences

- The backend works with no inbound access to Apigee data beyond one read-only identity; nothing in this plugin can
  change an Apigee organisation.
- Data is up to one collector period old unless a refresh is triggered (§11); the UI always shows its time.
- "Last call date" has day granularity, and "never seen" means "not within the observed history" until the plugin
  has run for longer than the window.
- Organisations on Pay-as-you-go without the Analytics add-on get the matrix and drift, and usage is reported
  `unknown` (ADR 0004), never "dormant".
- The proxy → KVM link is not available from metadata: the matrix shows KVMs per environment and per proxy scope,
  not "KVMs used by this proxy". The proxy → target server link depends on `targetServers[]` of the revision, which
  the reference says is not always filled.

## Open questions

- Fields of the `Deployment` object (`environment`, `apiProxy`, `revision`, `deployStartTime`, `state`): the schema
  page was not reached. LOT-005 records them from the reference when building the fixtures.
- Per-method permission for the methods not listed as verified above, and whether every one of those permissions is
  supported in a custom role: LOT-027.
- Whether `organizations.deployments.list` is subject to the same Spaces caveat as `apis.list` (its page does not
  say): LOT-007 treats it as possibly partial too and LOT-027 documents what was observed.
- HTTP path, response shape and permission of `organizations.environments.flowhooks.list`: the resource page read
  lists the method without its path. LOT-005 / LOT-007 record them from the method page.
- Whether Backstage rejects an expired token on a `jwks` entry, and the exact subject string the plugin receives:
  not stated on the page read. LOT-037 proves both with tests before the design ships; if expiry is not enforced,
  the lot stops and the alternative (Google ID token) or an in-plugin verification is decided in a superseding ADR.
- GitHub's JWKS URL and the lifetime of its OIDC tokens are not on the page read; LOT-037 cites them from GitHub's
  OpenID configuration document.
- *Closed 2026-11-28 by the operator:* Identity-Aware Proxy versus Google OAuth provider for the reference
  deployment → Google OAuth provider, no IAP.
- Whether a plugin can start one of its own scheduled tasks immediately through the scheduler service (the page
  shows `triggerTask` only on the test mock) or must call the documented trigger endpoint: LOT-037.
- Whether `organizations.deployments.list` alone is reliable at 6,000 deployments (no pagination documented) or the
  per-environment variant is safer: LOT-007 decides with a recorded response.
- Cloud Monitoring metrics for Apigee X (stage, labels, retention) if a second `UsageSource` is wanted.
- Deep-link URL patterns of the Apigee pages in the Google Cloud console: no documented pattern was found (the
  [UI overview](https://docs.cloud.google.com/apigee/docs/api-platform/fundamentals/ui-overview) describes menus,
  not URLs); see ADR 0005.
