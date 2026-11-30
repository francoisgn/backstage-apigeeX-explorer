# 0007 — Configuration as code and genericity: nothing company-specific in the repository

**Status:** Accepted — 2026-11-30 (operator, accepted at the merge of PR #72); implements the standing decision `repo.genericity` of
`docs/DECISIONS.md`

## Context

The repository is used as is by every adopter: they do not fork it to change a value. The operator's standing
decision `repo.genericity` says: no company-specific value and no hard-coded setting (project, organisation,
environment, host, URL, service account, team or company name) anywhere in the repository; every such value is a
configuration key with a neutral default or a placeholder; adopters override in their own YAML and operate in
GitOps.

What Backstage offers (read 2026-11-28, [Writing configuration](https://backstage.io/docs/conf/writing),
[Defining configuration](https://backstage.io/docs/conf/defining)):

- Several config files are merged: by default `app-config.yaml` then `app-config.local.yaml`; with `--config` flags
  "the last flag has the highest priority", and then the default files "are NOT loaded".
- "Objects are merged together deeply"; "Primitive values are completely replaced, as are arrays and all of their
  contents".
- Environment substitution `${MY_VAR}` and `${MY_VAR:-default-value}`; if a variable is missing "the entire
  configuration value will evaluate to `undefined`".
- `$include` loads `.json`, `.yml`, `.yaml` files (with a `#` fragment), `$file` and `$env` read a string;
  "All includes are loaded at startup".
- `APP_CONFIG_`-prefixed environment variables have the highest priority; the page recommends using them sparingly.
- A plugin declares its schema with `configSchema` (a `config.d.ts`), visibility `frontend`, `backend` (default) or
  `secret`.

## Options

1. **Sensible company-like defaults in code** (environment names `dev` / `prod`, a console URL, a domain). Works
   out of the box for one shape of company, silently wrong for the others, and invites forks. Rejected.
2. **Settings editable in the UI, stored in the database.** Not reviewable, not reproducible, diverges between
   instances, and needs write permissions the plugin otherwise never has. Rejected.
3. **Everything adopter-specific is configuration in the adopter's repository; the repository ships placeholders
   and neutral technical defaults; a CI guard enforces it** (chosen).

## Decision

1. **One configuration root: `apigeeExplorer`.** Every setting of the backend, the catalog module and the frontend
   lives under it, declared in `config.d.ts` with a description; visibility is `backend` unless the frontend needs
   the value (then `frontend`, listed and justified in the PR). No `secret` key exists: the plugin holds no
   credential (ADR 0003).
2. **Two kinds of values, and only two:**

   | Kind | Examples | In the repository |
   |---|---|---|
   | **Adopter values** | Apigee organisations, environment names and their order, sources of `spaces.json` / `desired-state.json`, allowed fetch hosts, console and other link URL templates, default owner, Space ids, team names | **No default.** Required keys fail at start-up with the key name; optional features stay off. Examples and docs use placeholders only |
   | **Technical tunables** | schedules, timeouts, rate limits, size bounds, retention, dormancy windows and rule thresholds, page sizes, the Google API base URL | A **neutral default** in code, documented in `config.d.ts`, always overridable |

   Nothing else is a setting. Product constants are not adopter values and stay in code: the plugin id, the
   annotation keys (ADR 0005), the entity type `apigee-api-proxy`, the contract `$id`s (ADR 0002), route names.
3. **Never hard-coded**, in code, tests, fixtures, templates, examples or docs: a real GCP project id or number, an
   Apigee organisation or environment name treated as known (`prod` is not special to the code), a host or URL of
   an adopter or of a console page, a service-account email, a person, team or company name, an internal path.
   The engines and the UI treat environment names, Space ids and exception classes as opaque strings from
   configuration and contracts.
4. **Placeholders.** Angle-bracket tokens (`<apigee-org>`, `<gcp-project-id>`, `<env-name>`,
   `<service-account-email>`, `<space-id>`, `<owner-entity-ref>`, `<github-org>/<repo>`, `<wif-provider>`,
   `<token-audience>`, `<platform-team>`), reserved example domains (`example.com`,
   `example.org`, `*.example`, `*.invalid`, `*.test`), and in fixtures obviously synthetic names (`demo-org`,
   `env-a`, `proxy-001`, `space-alpha`). Workflow templates take every organisation, project, environment, identity
   and path as a workflow **input or variable**, never as a literal.
5. **Defaults that were candidates for hard-coding, now configuration** (amends the earlier ADRs where they
   suggested otherwise):
   - console and other action-link URLs: **no URL template ships in code**; `apigeeExplorer.links.*` are adopter
     values, and the example file shows the placeholder form (ADR 0005 §5);
   - the Management API base URL: `apigeeExplorer.apigee.baseUrl`, technical default `https://apigee.googleapis.com`
     (the documented service endpoint, ADR 0003);
   - dormancy windows, rules and exception classes: technical defaults for windows only; **no rule and no exception
     class is built in**: with no `rules` configured, usage is displayed and nothing is classified (ADR 0004 §6);
   - drift: no tolerance and no built-in exclusion (operator decision `drift.policy`); an exclusion is an explicit
     entry of `apigeeExplorer.drift.exclusions[]` with a mandatory `reason`, reviewed in the adopter's repository,
     and excluded items stay visible (ADR 0004 §5);
   - refresh: `apigeeExplorer.refresh.enabled`, `.minIntervalSeconds`, `.allowedScopes` are technical tunables;
     `.allowedSubjects` is an adopter value with no default (empty = no external caller). The trust itself (issuer,
     JWKS URL, audience) is Backstage's `backend.auth.externalAccess` in the adopter's repository; the backend URL
     and the token audience the adopter's CI uses are workflow inputs (ADR 0003 §11);
   - matrix columns: exactly `organizations[].environments`, in the configured order; no environment is discovered
     and shown unless listed (or `environments: all` is set explicitly).
6. **How adopters override.** Their settings live in **their** Backstage repository: `app-config.yaml` plus overlays
   (`app-config.<environment>.yaml` passed with `--config`, or `$include` of a dedicated
   `apigee-explorer.yaml`), with `${VAR}` substitution for what differs per deployment. Because arrays are replaced
   as a whole when files are merged, list-valued keys (`environments`, `rules`) are documented as "define the whole
   list in one file", and the structure prefers maps keyed by id where partial override is useful
   (`exceptions.<class>`, `links.<name>`).
7. **GitOps only.** Configuration and the two contract files change through reviewed commits in the adopter's
   repositories; the plugin reads them. The plugin has no settings screen, no write endpoint for configuration, no
   "save" in the UI, and stores no configuration in its database (the database holds collected data and reports
   only). The one write endpoint, "refresh now", changes no setting and accepts no data: it re-reads the configured
   sources (ADR 0003 §11). A configuration change takes effect at the next backend start (Backstage loads includes at start-up);
   contract files refresh on their schedule.
8. **Reference deployment, not a built-in one** (operator decision `deploy.reference`): Backstage on Google Cloud
   with Google OAuth sign-in, runtime identity through ADC, GitHub Actions through Workload Identity Federation is
   the first path documented in `HOW_TO_INTEGRATE.md` and exercised by the examples. Nothing in code assumes it:
   every element of it is a configuration value or a template input, and other setups are variants of the same
   keys. Permission policy examples use placeholder group references.
9. **Enforcement.** A genericity guard (LOT-036), `scripts/genericity-check.py` (standard library, tested by
   `scripts/tests/`), runs in the `check` job of `ci.yml` and in `scripts/local-check.sh`: it fails on forbidden
   patterns outside the allowed placeholders (GCP project-id and project-number shapes in GCP contexts, domains
   other than the reserved ones and an allow-list of official documentation hosts, e-mail addresses, service
   account e-mails not written with placeholders, literal environment names compared in `plugins/*/src`), with a
   reviewed allow-list file, `scripts/genericity-allowlist.txt` (a reason per entry; a stale entry fails). The
   vendored `.harness/` and the `.claude/` files `.harness/lock` lists are not scanned: they belong to the harness
   repository; nor is the vendored Yarn release `.yarn/releases/` (third-party code). A test that the example configuration contains
   only placeholders or documented technical defaults is delivered by LOT-006
   (`plugins/apigee-explorer-backend/src/config.test.ts`).

## Consequences

- A first install does nothing until the adopter names an organisation and its environments: deliberate. Demo mode
  (LOT-012) is the zero-configuration path, on synthetic data.
- The plugin cannot offer one-click console links out of the box; the integration guide gives the adopter the steps
  to fill the templates.
- More configuration keys to document and validate; `config.d.ts`, the example file and the reader are tested
  together (LOT-006).
- Reviewers have a mechanical check for leaks, and the allow-list makes every exception visible in a diff.

## Open questions

- Settled by LOT-036: the guard scopes each pattern to its context (`--project`, `gcloud projects <verb>`,
  `projects/` and `organizations/` resource paths, keys naming a project, URLs, SSH remotes) and counts
  a project id only in the documented shape (6 to 30 characters, lowercase letters, digits and hyphens, starting
  with a letter, not ending with a hyphen:
  [Creating and managing projects](https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects));
  a value passes only when it is entirely placeholder, otherwise its literal remainder is checked; GitHub links are
  allowed per owner. The script's header cites the source of every rule.
- Not checked yet by the guard (known gaps, tracked in issue #48): bare host names outside a URL, an e-mail or an
  SSH remote; an unquoted protocol-relative `//host` (a quoted one is checked); a value split across lines, except
  the environment comparisons in `plugins/*/src`; environment names compared through other forms than `===` / `!==`,
  string methods, `[…].includes()` and `switch` (e.g. `new Set([…]).has(env)`, a lookup in an object keyed by
  environment); an unquoted identifier in a code sample of a Markdown file is read as a literal (quote it or use a
  placeholder).
