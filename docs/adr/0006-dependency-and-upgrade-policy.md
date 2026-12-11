# 0006 — Dependencies: `versions:bump` for Backstage, Dependabot for the rest, scheduled CVE audit

**Status:** Accepted — 2026-11-30 (operator, accepted at the merge of PR #72)

## Context

A Backstage plugin lives inside the adopter's Backstage app: its `@backstage/*` dependencies must be coherent with
one Backstage release, and an open-source plugin with stale or vulnerable dependencies is not adopted.

Facts (read 2026-11-28):

- `yarn backstage-cli versions:bump` moves "all `@backstage` packages and dependencies you're using to the latest
  versions"; the main line is released monthly, `--release next` follows the weekly line, `--pattern` extends the
  bump to other scopes; the version is recorded in `backstage.json`; with the Backstage yarn plugin (yarn 4.1.1 or
  later) dependencies can be written `"backstage:^"` and resolved from `backstage.json`
  ([Keeping Backstage updated](https://backstage.io/docs/getting-started/keeping-backstage-updated)).
- Dependabot: `groups` (patterns, `update-types`, `applies-to` version or security updates), `ignore` with
  wildcards, and a default cooldown of 3 days on version updates that "does not apply to security updates"
  ([Dependabot options reference](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference)).
- `yarn npm audit` audits installed packages; `--all` covers every workspace, `--recursive` transitive
  dependencies, `--environment production` leaves out `devDependencies`, `--severity` sets the threshold; it exits
  non-zero on a finding ([yarn npm audit](https://yarnpkg.com/cli/npm/audit)).
- Changesets is "a tool to manage versioning and changelogs with a focus on monorepos"
  ([changesets](https://github.com/changesets/changesets)).
- npm trusted publishing publishes from GitHub Actions with OIDC, without a long-lived token; it needs
  `id-token: write`, npm CLI 11.5.1 or later and Node 22.14.0 or later, and generates provenance attestations
  automatically for public packages from public repositories
  ([Trusted publishers](https://docs.npmjs.com/trusted-publishers)).
- The harness `security` job runs SAST (Semgrep), SCA (Trivy) and secrets (gitleaks) on ready PRs and **weekly**;
  the weekly run is the project's regular CVE check; actions are pinned by SHA
  (`.github/workflows/harness.yml`, `.harness/docs/CI-BASELINE.md`).
- `.github/dependabot.yml` ignores `@backstage/*` and `@backstage-community/*` and records the working assumption
  that an `ignore` rule also suppresses Dependabot **security** PRs for those names (the options reference read
  does not say either way).

## Options

1. **Dependabot for everything, `@backstage/*` included.** One PR per package (or one group) that moves packages
   independently of the Backstage release manifest: mixed releases, the exact situation `versions:bump` exists to
   avoid. Rejected.
2. **Renovate with a Backstage preset.** Capable, but a second bot and configuration when Dependabot is already
   required by the harness for actions. Rejected for now.
3. **Manual upgrades only.** Drifts within months. Rejected.
4. **`versions:bump` for Backstage on a schedule, Dependabot for everything else, a scheduled audit** (chosen).

## Decision

1. **Backstage packages** (`@backstage/*`, `@backstage-community/*`) are upgraded **only** by
   `yarn backstage-cli versions:bump`, all together, in one PR. A scheduled workflow (monthly, after the main-line
   release, plus manual dispatch) runs it and opens a draft PR; a human or agent finishes it (changelog, changeset).
   Dependabot ignores these scopes (already so in `.github/dependabot.yml`), for version **and**, by assumption,
   security PRs: a CVE in a Backstage package is reported by the weekly Trivy scan and fixed by a `versions:bump`
   (the monthly one, or an immediate one for a high severity).
2. **Other npm dependencies and GitHub Actions**: Dependabot weekly, minor and patch grouped in one PR, majors one
   by one. Dependabot security updates stay enabled for them.
3. **Supported Backstage range**: each plugin release states the Backstage release it was built and tested against
   (`backstage.json`, README badge, changelog). No promise for older releases; an adopter on an older Backstage uses
   the plugin release that matches.
4. **CVE checks**:
   - on every ready PR and **weekly**: the harness `security` job (Trivy for dependencies, `yarn.lock` included;
     Semgrep; gitleaks). This is the one scheduled CVE check; no second audit workflow is added;
   - locally: `yarn npm audit --all --recursive --environment all --severity low --no-deprecations` in the full mode
     of `scripts/local-check.sh`, as a second opinion before a release (amended 2026-12-09, see Deviation);
   - a finding is tracked in a `type: security` issue (no detail beyond the advisory id, per `SECURITY.md`); an
     advisory is ignored only by id, in the scanner's ignore file, with a comment giving the reason and a review
     date.
5. **Runtime dependencies are kept minimal** in the published packages: `google-auth-library` (one suite-wide major, 11.x, which requires Node 22 or later: `docs/DECISIONS.md` `deps.google-auth`), Zod, the Backstage
   packages, and what the UI strictly needs. A new runtime dependency is a consequential action (harness rule):
   the PR names it, its licence and why it is needed.
6. **Releases**: Changesets for versions and changelogs; the four packages are released together (a `fixed` group)
   until 1.0; publication from GitHub Actions with npm trusted publishing and provenance, after operator approval
   on a protected environment (LOT-029).
7. **Zod** is pinned to one major; a major upgrade follows the contract procedure of ADR 0002.

## Consequences

- Upgrade PRs are few and predictable: one Backstage PR a month, one grouped Dependabot PR a week.
- A Backstage upgrade can require code changes; it is a lot like any other, with its issue.
- The weekly scan can report a vulnerability in a transitive dependency that only a Backstage release fixes: the
  issue then waits on the next `versions:bump` and says so.
- Whether or not `ignore` really suppresses security PRs, the policy holds: Backstage CVEs are seen by Trivy and
  fixed by `versions:bump`.

## Open questions

- That the weekly Trivy scan actually reads `yarn.lock` once it exists: checked by LOT-003 with a known advisory.
- Whether published plugin packages should declare `@backstage/*` as `dependencies` or `peerDependencies`: follow
  what the Backstage CLI template of the pinned release generates (LOT-001), and record it here as an amendment.

## Amendment (LOT-001, 2026-11-28): `@backstage/*` as `dependencies`, `react` as a peer

Read on 2026-11-28 from the templates of the Backstage release pinned in `backstage.json` (1.57.4), at the tag
`v1.57.4` of `github.com/backstage/backstage`: `packages/cli-module-new` (version 0.1.9 there), the generator behind
`backstage-cli new`:

- `@backstage/*` packages the code imports at run time (`backend-plugin-api`, `frontend-plugin-api`,
  `core-components`, and the like) are **`dependencies`** of the generated plugin packages, not `peerDependencies`,
  with the version written by the template's `versionQuery` helper at generation time; `@backstage/cli` and the test
  utilities (`backend-test-utils`) are `devDependencies`. Sources:
  [`backend-plugin/package.json.hbs`](https://github.com/backstage/backstage/blob/v1.57.4/packages/cli-module-new/templates/backend-plugin/package.json.hbs),
  [`frontend-plugin/package.json.hbs`](https://github.com/backstage/backstage/blob/v1.57.4/packages/cli-module-new/templates/frontend-plugin/package.json.hbs).
- The generated `frontend-plugin` template declares `react` as its only **`peerDependencies`** entry (same
  `frontend-plugin/package.json.hbs`); the
  [`legacy-frontend-plugin`](https://github.com/backstage/backstage/blob/v1.57.4/packages/cli-module-new/templates/legacy-frontend-plugin/package.json.hbs)
  template also declares `react-dom` and `react-router-dom`. This repository's frontend declares the three (the host
  app owns them; they are also `devDependencies` for tests) because the installed `@backstage/frontend-plugin-api`
  lists `react`, `react-dom` and `react-router-dom` among its own `peerDependencies`
  (`node_modules/@backstage/frontend-plugin-api/package.json`).
- This repository follows the generated shape. `versions:bump` rewrites those ranges together with `backstage.json`.
  Whether the published packages should instead peer-depend on `@backstage/*` stays decided with LOT-029 (release),
  against what an adopter's app deduplicates in practice; nothing is published before then.

## Amendment (LOT-001 review, 2026-11-28): the committed Yarn release

`.yarn/releases/yarn-4.13.0.cjs` (`yarnPath` in `.yarnrc.yml`) is the **official** Yarn 4.13.0 binary: the file
`bin/yarn.js` of the npm package [`@yarnpkg/cli-dist@4.13.0`](https://www.npmjs.com/package/@yarnpkg/cli-dist)
(repository `yarnpkg/berry`), sha256 `730e0619753d39754c9e7613c7e57f084ea18b3244f5ba9a5a60bd3da048450b`. The copy
bundled in `@backstage/create-app` 0.9.4 has a different hash (`d12f7b35…`, an older build of the bundled
node-tar) and is not used. To verify: `npm pack @yarnpkg/cli-dist@4.13.0`, unpack, `sha256sum package/bin/yarn.js`.
A Yarn upgrade replaces the file the same way and updates this paragraph.


## Amendment (LOT-003, 2026-11-28): what was checked, and one deviation

- **Trivy reads `yarn.lock`** (the open question above). Run with Trivy 0.62.1, the image version of the harness
  `security.yml` pinned at `harness.yml`, `fs --scanners vuln`: on the repository's lockfile the report has one
  result, target `yarn.lock`, type `yarn`, 164 packages, `@backstage/*` among them, 0 HIGH or CRITICAL findings. On a
  copy of the lockfile where `lodash`, a dependency of `@backstage/*` packages, is set to 4.17.15, the same command
  reports four HIGH advisories (CVE-2020-8203, CVE-2021-23337, and two more) and exits 1. Trivy states that it
  "suppresses dependencies for development and testing" (flag `--include-dev-deps`): a CVE in a `devDependency` is
  not reported by the weekly scan; the full-mode audit below does not report it either (`--environment production`).
- Trivy exits 0 on a tree with no supported file, so `harness.yml` gets a weekly job `scan-coverage`
  (`scripts/trivy-coverage-check.py`) that fails when the report has no `yarn` result for `yarn.lock` with
  packages, or none starting with `@backstage/`. It is a second Trivy run (its own database download, about a minute
  a week), not a second audit: it lists packages and reports no advisory, so "no second audit workflow" holds.
- Dependabot: the options reference marks `ignore` with the security-updates icon and says options so marked "also
  change how Dependabot creates pull requests for security updates" (read 2026-11-28): the working assumption of
  `.github/dependabot.yml` is confirmed, Dependabot opens no security PR for `@backstage/*`.
- **Gap**: with dev dependencies suppressed, Trivy reads 164 of the 1820 entries of `yarn.lock`; the
  development-only `@backstage/*` packages (`@backstage/cli` and the like) are scanned by no channel (Trivy,
  `yarn npm audit --environment production`, Dependabot, which ignores the scope); other development dependencies
  stay covered by Dependabot.
  Recorded in `SECURITY.md`; closing it is a decision.
- **Deviation**: the full-mode audit is `yarn npm audit --all --recursive --environment production --severity high`
  (`scripts/yarn-audit.sh`). Without `--severity` the command exits 1 today on 16 moderate or low entries, mostly
  deprecation notices of build tooling, which no PR can clear and which would leave the local check permanently
  red; `high` is the threshold of the Trivy gate. An unreachable registry ends the step INCOMPLETE (exit 75), never OK.
- **Amended 2026-12-09** (suite rule G5, operator decision on gcp-backstage-plugins/backstage-gcp-core#47): advisories
  of development dependencies and low or moderate advisories count. The full-mode audit is now
  `yarn npm audit --all --recursive --environment all --severity low --no-deprecations` (`--no-deprecations` keeps
  the deprecation notices, which are not advisories, out of the gate); an advisory is fixed by an identical root
  resolution when a compatible fixed version exists, otherwise it is a dated exception ignored by id in
  `scripts/yarn-audit.sh` (`docs/DECISIONS.md` › `deps.audit`). The gap above narrows to the release audit.
- The Dependabot `npm-minor-patch` group states `patterns: ["*"]` next to `update-types`: the options reference read
  does not say whether a group of `update-types` alone is valid.
- `backstage-bump.yml` (monthly, day 18, and manual): `yarn backstage-cli versions:bump --release main|next`, then
  a draft PR from `chore/backstage-bump-<release>` only if the working tree changed. Checked locally: with the
  pinned release already current the command changes nothing, so no PR would be opened. The draft-PR path was not run
  here (it needs the repository setting "Allow GitHub Actions to create and approve pull requests").
