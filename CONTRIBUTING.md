# Contributing

Humans and coding agents follow the same path. The agents' rules are in [AGENTS.md](AGENTS.md) and `CLAUDE.md`; this
file is the way in for everyone. The project is **pre-alpha**: the code is built in lots, see
[docs/LOTS.md](docs/LOTS.md).

## In short

1. **An issue first**: look for a duplicate, then describe the intent (what the user gets, the error
   cases, the definition of done) with one of the forms (bug, feature, task or lot, feedback, fork change). A small
   fix can do without one (`Direct-PR: <reason>` in the PR).
2. **Claim the issue**: a comment whose first line is `/claim <agent-id>` (a human: your handle), followed by a 3 to
   5 bullet plan. Do not take over an issue that is already claimed.
3. **A branch** `<type>/<short-name>` (`lot`, `fix`, `feat`, `chore`, `docs`) from the up-to-date `master`; atomic
   commits, one per issue. `master` is the only long-lived branch.
4. **Local checks before pushing**:
   ```bash
   bash scripts/local-check.sh          # same steps as .github/workflows/ci.yml; INCOMPLETE means a tool is missing
   bash scripts/local-check.sh --quick  # only the steps whose paths changed
   ```
   The Node step needs Node `^24.15.0 || ^26.13.0` (`engines` in `package.json`, set by the Backstage release pinned in
   `backstage.json`): `yarn install --immutable && yarn tsc && yarn lint && yarn test && yarn build`, from the root.
   Check your Node first with `node scripts/check-node-version.cjs` (CI and `local-check.sh` run it before the
   install): Yarn 4 does not enforce `engines`, so the root `preinstall` repeats the check but Yarn shows its message
   only in the build log it points to.
5. **A draft PR**, `Closes #n` per issue, what was verified, what was not. "Ready for review"
   when everything is done and reviewed: the CI does not run on a draft.
6. **Review**: a reviewer different from the author (a human, or another model for an agent). Answer every finding.

No Developer Certificate of Origin (DCO) sign-off is required. By contributing you agree that your contribution is
licensed under the [Apache License 2.0](LICENSE).

## Labels and triage

Every issue carries a type, a priority, a difficulty and a status (`status: needs-triage` until the maintainer sets
the others; then `status: ready`, `status: claimed`, `status: blocked`, `status: needs-decision`). Project labels say
where the work is: `area: frontend`, `area: backend`, `area: schemas`, `area: templates`, `area: docs`, `area: ci`.
Reports from forks carry `fork-change`.

## Lots and architecture decisions

Work is planned in lots ([docs/LOTS.md](docs/LOTS.md)): one `type: epic` issue per lot, sub-issues for the tasks. A
decision that is hard to reverse (a schema shape, a storage choice, an API contract) is recorded as an ADR
([docs/adr/README.md](docs/adr/README.md)) in the same PR.

## What a PR must keep true

- The tests pass, and each new test fails without the change.
- `schemas/` and `templates/` are a public contract: changes are backward compatible (new fields optional or with a
  default) and `HOW_TO_INTEGRATE.md` stays true.
- The README stays up to date: badges, architecture diagram, progress table (`/readme-update`, or by hand).
- No secret, no personal data, no company name, project id or internal URL in the code, the tests, the logs, the
  examples or the PR.
- Never invent an Apigee, Backstage or Google Cloud API, field or permission: cite the official documentation.

## Working in a fork

Changed the plugin, a schema, a template or the playbook in your fork? Open a **Fork change** issue here with the
intent, the change and the failure it answers, even if you do not plan a PR: it is triaged here and may be
backported. Coding agents in a fork do it for you, with your OK: see [AGENTS.md](AGENTS.md) › Working in a fork. The
maintainer finds them with `is:issue is:open "Fork change:" in:title`.

## Reading the project state

The labels say where each issue stands. The progress table of the [README](README.md#progress) gives the view per
lot; GitHub milestones, the view per version.

## Reporting a flaw

Never in a public issue: use the repository's Security tab, "Report a vulnerability" ([SECURITY.md](SECURITY.md)).
