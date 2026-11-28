# 0006 — Dependencies: `versions:bump` for Backstage, Dependabot for the rest, scheduled CVE audit

**Status:** Proposed — 2026-11-28 (the operator accepts)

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
- The harness already runs secrets, SAST and SCA in its `security` job and pins actions by SHA
  (`.github/workflows/harness.yml`, `.harness/docs/CI-BASELINE.md`).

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
   Dependabot ignores these scopes (already so in `.github/dependabot.yml`).
2. **Other npm dependencies and GitHub Actions**: Dependabot weekly, minor and patch grouped in one PR, majors one
   by one. Security updates stay enabled for every dependency.
3. **Supported Backstage range**: each plugin release states the Backstage release it was built and tested against
   (`backstage.json`, README badge, changelog). No promise for older releases; an adopter on an older Backstage uses
   the plugin release that matches.
4. **CVE checks**:
   - on every ready PR and on `master`: the harness `security` job (SCA, SAST, secrets);
   - weekly, scheduled: `yarn npm audit --all --recursive --environment production --severity high`; a finding
     opens or updates **one** `type: security` issue (no detail beyond the advisory id, per `SECURITY.md`);
   - an advisory is ignored only by id, in `.yarnrc.yml` (`npmAuditIgnoreAdvisories`), with a comment giving the
     reason and a review date.
5. **Runtime dependencies are kept minimal** in the published packages: `google-auth-library`, Zod, the Backstage
   packages, and what the UI strictly needs. A new runtime dependency is a consequential action (harness rule):
   the PR names it, its licence and why it is needed.
6. **Releases**: Changesets for versions and changelogs; the four packages are released together (a `fixed` group)
   until 1.0; publication from GitHub Actions with npm trusted publishing and provenance, after operator approval
   on a protected environment (LOT-029).
7. **Zod** is pinned to one major; a major upgrade follows the contract procedure of ADR 0002.

## Consequences

- Upgrade PRs are few and predictable: one Backstage PR a month, one grouped Dependabot PR a week.
- A Backstage upgrade can require code changes; it is a lot like any other, with its issue.
- The weekly audit can report a vulnerability in a transitive dependency that only a Backstage release fixes: the
  issue then waits on the next `versions:bump` and says so.

## Open questions

- Whether a Dependabot `ignore` entry also suppresses **security** updates for the ignored names is not stated in
  the part of the reference that was read; LOT-003 checks it and, if it does, replaces `ignore` with a group rule.
- Whether published plugin packages should declare `@backstage/*` as `dependencies` or `peerDependencies`: follow
  what the Backstage CLI template of the pinned release generates (LOT-001), and record it here as an amendment.
