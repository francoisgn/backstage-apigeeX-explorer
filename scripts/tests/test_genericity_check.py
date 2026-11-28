"""Tests of scripts/genericity-check.py (standard library only: `python3 -m unittest discover -s scripts/tests`).

Each rule has a failing and a passing sample. The forbidden samples are assembled at run time from fragments, so this
file never holds one literally (the guard scans it too): nothing here is a real account, project, host or address.
"""
import pathlib
import subprocess
import sys
import tempfile
import textwrap
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "genericity-check.py"

AT = "@"
SA_DOMAIN = ".iam." + "gserviceaccount.com"
SAMPLE_PROJECT = "zq" + "lab-" + "proj-4821"          # matches the documented project-id format
SAMPLE_SA = "ci-" + "deployer" + AT + SAMPLE_PROJECT + SA_DOMAIN
SAMPLE_COMPUTE_SA = "4821" + "93017" + "-compute" + AT + "developer." + "gserviceaccount.com"
SAMPLE_EMAIL = "jane" + ".roe" + AT + "corp-" + "mail.net"
SAMPLE_HOST = "portal" + ".intranet-" + "zq.net"
SAMPLE_NUMBER = "4821" + "93017" + "55"
SAMPLE_ORG = "zq" + "-apis"


class GuardCase(unittest.TestCase):
    """Runs the guard on a temporary tree (not a git repository: every file is scanned)."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._tmp.name)
        self.allowlist = self.root / "allow.txt"
        self.allowlist.write_text("", encoding="utf-8")

    def tearDown(self):
        self._tmp.cleanup()

    def write(self, rel, content, raw=False):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        if raw:
            path.write_bytes(content)
        else:
            path.write_text(textwrap.dedent(content), encoding="utf-8")
        return path

    def run_guard(self):
        proc = subprocess.run(
            [sys.executable, str(SCRIPT), "--root", str(self.root), "--allowlist", str(self.allowlist)],
            capture_output=True, text=True, check=False)
        return proc.returncode, proc.stdout + proc.stderr

    def assert_fails(self, rule, placeholder=None):
        code, out = self.run_guard()
        self.assertEqual(code, 1, out)
        self.assertIn(f"[{rule}]", out)
        if placeholder:
            self.assertIn(placeholder, out)
        return out

    def assert_passes(self):
        code, out = self.run_guard()
        self.assertEqual(code, 0, out)
        return out


class ServiceAccountEmail(GuardCase):
    def test_literal_account_and_project_fails_with_placeholder_hint(self):
        self.write("docs/setup.md", f"Grant the role to {SAMPLE_SA}.\n")
        out = self.assert_fails("sa-email", "<service-account-email>")
        self.assertIn("docs/setup.md:1", out)
        self.assertIn(SAMPLE_SA, out)  # identities are shown, the finding must be actionable

    def test_other_google_service_account_domains_fail(self):
        self.write("docs/setup.md", f"Default compute identity: {SAMPLE_COMPUTE_SA}\n")
        self.assert_fails("sa-email", "<service-account-email>")

    def test_placeholders_pass(self):
        self.write("docs/setup.md", """\
            member: <service-account>@<gcp-project-id>.iam.gserviceaccount.com
            member: ${{ vars.SA_NAME }}@${{ vars.GCP_PROJECT_ID }}.iam.gserviceaccount.com
            member: <service-account-email>
            """)
        self.assert_passes()


class Email(GuardCase):
    def test_literal_email_fails(self):
        self.write("README.md", f"Contact {SAMPLE_EMAIL} for access.\n")
        self.assert_fails("email", "<email>")

    def test_reserved_domains_and_package_scopes_pass(self):
        self.write("README.md", """\
            Contact someone@example.com, ops@example.org, a@b.example, x@y.test, z@w.invalid.
            Install @backstage/plugin-catalog and read @AGENTS.md.
            """)
        self.assert_passes()


class GcpProjectId(GuardCase):
    def test_literal_project_flag_fails_in_workflow_doc_and_test(self):
        for rel in (".github/workflows/deploy.yml", "docs/howto.md", "plugins/x/src/a.test.ts"):
            with self.subTest(rel=rel):
                for f in self.root.rglob("*"):
                    if f.is_file() and f != self.allowlist:
                        f.unlink()
                self.write(rel, f"run: gcloud apigee apis list --project={SAMPLE_PROJECT}\n")
                self.assert_fails("gcp-project-id", "<gcp-project-id>")

    def test_literal_project_key_and_resource_name_fail(self):
        self.write("docs/a.md", f"CLOUDSDK_CORE_PROJECT={SAMPLE_PROJECT}\n")
        self.write("docs/c.yml", f"with:\n  project_id: '{SAMPLE_PROJECT}'\n")
        self.write("docs/b.md", f"GET /v1/projects/{SAMPLE_PROJECT}/locations\n")
        out = self.assert_fails("gcp-project-id")
        self.assertIn("docs/a.md:1", out)
        self.assertIn("docs/b.md:1", out)
        self.assertIn("docs/c.yml:2", out)

    def test_placeholders_pass(self):
        self.write(".github/workflows/deploy.yml", """\
            run: |
              gcloud apigee apis list --project=<gcp-project-id>
              gcloud apigee apis list --project=${{ inputs.project_id }}
              gcloud apigee apis list --project ${{ vars.GCP_PROJECT_ID }}
              gcloud apigee apis list --project="$PROJECT_ID"
              gcloud apigee apis list --project=PROJECT_ID
            """)
        self.write("docs/api.md", "POST /v1/organizations?parent=projects/<gcp-project-id>\n"
                                  "GET /v1/{name=projects/*/locations/*}\n")
        self.assert_passes()


class GcpProjectNumber(GuardCase):
    def test_literal_project_number_fails(self):
        self.write("docs/a.md", f"resource: projects/{SAMPLE_NUMBER}/serviceAccounts\n")
        self.assert_fails("gcp-project-number", "<gcp-project-number>")

    def test_placeholder_and_github_projects_url_pass(self):
        self.allowlist.write_text("url-host  **  github.com  # test: an allowed documentation host\n",
                                  encoding="utf-8")
        self.write("docs/a.md", "resource: projects/<gcp-project-number>/serviceAccounts\n"
                                "board: https://github.com/orgs/some-owner/projects/3\n")
        self.assert_passes()


class Organization(GuardCase):
    def test_literal_organization_fails(self):
        self.write(".github/workflows/x.yml", f"run: curl \"$API/v1/organizations/{SAMPLE_ORG}/apis\"\n")
        self.assert_fails("org-name", "<apigee-org>")

    def test_placeholders_pass(self):
        self.write("docs/a.md", """\
            GET /v1/organizations/<apigee-org>/apis
            GET /v1/{parent=organizations/*}/environments
            GET /v1/organizations/${ORG}/apis
            GET /v1/organizations/ORGANIZATION_ID:getIamPolicy
            """)
        self.assert_passes()


class UrlHost(GuardCase):
    def test_host_neither_reserved_nor_allowed_fails_without_printing_credentials(self):
        secret = "s3cr" + "etvalue"
        self.write("docs/a.md", f"See https://user:{secret}{AT}{SAMPLE_HOST}:8443/wiki?token={secret} for details.\n")
        out = self.assert_fails("url-host", "example.com")
        self.assertIn(SAMPLE_HOST, out)
        self.assertNotIn(secret, out)

    def test_reserved_placeholder_and_allowed_hosts_pass(self):
        self.allowlist.write_text("url-host  docs/*  backstage.io  # test: official Backstage documentation\n",
                                  encoding="utf-8")
        self.write("docs/a.md", """\
            https://example.com/x https://api.example.org http://intranet.example https://a.b.test/
            https://nothing.invalid http://localhost:7007 http://127.0.0.1:7007 http://192.0.2.10/
            https://<backstage-host>/api https://${BACKEND_HOST}/refresh https://backstage.io/docs/conf/writing.
            """)
        self.assert_passes()

    def test_allowed_host_outside_its_path_glob_fails(self):
        self.allowlist.write_text("url-host  docs/*  backstage.io  # test: official Backstage documentation\n",
                                  encoding="utf-8")
        self.write("docs/a.md", "https://backstage.io/docs\n")
        self.write("src/b.ts", "const u = 'https://backstage.io/docs';\n")
        out = self.assert_fails("url-host")
        self.assertIn("src/b.ts:1", out)
        self.assertNotIn("docs/a.md:1", out)


class EnvironmentLiteral(GuardCase):
    def test_comparison_to_a_literal_in_plugin_source_fails(self):
        self.write("plugins/apigee-explorer-common/src/matrix.ts", """\
            export function isLast(env: { name: string }) {
              return env.name === 'prod';
            }
            """)
        out = self.assert_fails("env-literal")
        self.assertIn("plugins/apigee-explorer-common/src/matrix.ts:2", out)

    def test_reversed_comparison_fails(self):
        self.write("plugins/p/src/a.tsx", "if (\"staging\" !== environmentName) { return null; }\n")
        self.assert_fails("env-literal")

    def test_tests_other_paths_and_non_name_comparisons_pass(self):
        self.write("plugins/p/src/a.test.ts", "expect(env.name === 'prod').toBe(true);\n")
        self.write("plugins/p/src/__tests__/b.ts", "if (env === 'prod') {}\n")
        self.write("docs/example.ts", "if (env === 'prod') {}\n")
        self.write("plugins/p/src/c.ts", """\
            if (typeof env === 'string' && env !== '') {}
            if (process.env.NODE_ENV === 'production') {}
            const order = config.getStringArray('apigeeExplorer.organizations.environments');
            """)
        self.assert_passes()


class AllowList(GuardCase):
    def test_entry_with_reason_suppresses_the_finding(self):
        self.allowlist.write_text(f"email  README.md  {SAMPLE_EMAIL}  # test: a documented address\n",
                                  encoding="utf-8")
        self.write("README.md", f"Contact {SAMPLE_EMAIL}.\n")
        self.assert_passes()

    def test_stale_entry_fails(self):
        self.allowlist.write_text(f"email  README.md  {SAMPLE_EMAIL}  # test: no longer used\n", encoding="utf-8")
        self.write("README.md", "Nothing here.\n")
        code, out = self.run_guard()
        self.assertEqual(code, 1, out)
        self.assertIn("stale", out)

    def test_entry_without_reason_fails(self):
        self.allowlist.write_text(f"email  README.md  {SAMPLE_EMAIL}\n", encoding="utf-8")
        self.write("README.md", f"Contact {SAMPLE_EMAIL}.\n")
        code, out = self.run_guard()
        self.assertEqual(code, 1, out)
        self.assertIn("reason", out)

    def test_unknown_rule_fails(self):
        self.allowlist.write_text("no-such-rule  **  x  # test\n", encoding="utf-8")
        code, out = self.run_guard()
        self.assertEqual(code, 1, out)
        self.assertIn("no-such-rule", out)


class Scope(GuardCase):
    def test_vendored_and_generated_files_are_skipped_and_listed(self):
        self.write(".harness/docs/x.md", f"{SAMPLE_EMAIL}\n")
        self.write(".harness/lock", "version\t0.0.0\nfile\tabc\t.claude/skills/x/SKILL.md\n")
        self.write(".claude/skills/x/SKILL.md", f"{SAMPLE_EMAIL}\n")
        self.write("docs/diagrams/a.svg", f"<svg><text>{SAMPLE_EMAIL}</text></svg>\n")
        self.write("yarn.lock", f"resolved \"https://{SAMPLE_HOST}/x.tgz\"\n")
        self.write("plugins/p/dist/index.js", f"// {SAMPLE_EMAIL}\n")
        out = self.assert_passes()
        for listed in (".harness/", ".harness/lock", "*.svg", "yarn.lock", "dist/"):
            self.assertIn(listed, out)

    def test_undecodable_file_is_incomplete_not_clean(self):
        self.write("docs/bad.md", b"\xff\xfe\x00bad", raw=True)
        code, out = self.run_guard()
        self.assertEqual(code, 2, out)
        self.assertIn("INCOMPLETE", out)
        self.assertIn("docs/bad.md", out)

    def test_findings_win_over_incomplete(self):
        self.write("docs/bad.md", b"\xff\xfe\x00bad", raw=True)
        self.write("docs/a.md", f"{SAMPLE_EMAIL}\n")
        code, out = self.run_guard()
        self.assertEqual(code, 1, out)

    def test_clean_tree_passes(self):
        self.write("README.md", "# Demo\n\nNothing company-specific: see https://example.com.\n")
        out = self.assert_passes()
        self.assertIn("OK", out)


if __name__ == "__main__":
    unittest.main()
