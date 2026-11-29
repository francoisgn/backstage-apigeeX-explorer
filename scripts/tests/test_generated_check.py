"""Tests of scripts/generated-check.cjs, the slot for generated-file checks of the `node` job (issue #8).

The script runs every script of the root package.json named `check:generated:*` (a future `schemas:check`, API
reports...), runs all of them even when one fails, and fails if any did. Each test builds a throwaway root with its own
package.json; no yarn and no network are needed. Usage: `python3 -m unittest discover -s scripts/tests`.
"""
import json
import pathlib
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "generated-check.cjs"


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class GeneratedCheckCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = pathlib.Path(self._tmp.name)

    def run_check(self, scripts):
        (self.root / "package.json").write_text(json.dumps({"name": "root", "scripts": scripts}))
        return subprocess.run(
            ["node", str(SCRIPT), "--root", str(self.root)], capture_output=True, text=True, timeout=60
        )

    def test_no_registered_check_is_ok_and_says_so(self):
        r = self.run_check({"tsc": "tsc", "check:generated": "x"})
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("no generated-file check registered", r.stdout)

    def test_passing_checks_run_and_are_listed(self):
        r = self.run_check({"check:generated:schemas": "true", "check:generated:api": "true"})
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("check:generated:schemas", r.stdout)
        self.assertIn("check:generated:api", r.stdout)

    def test_a_failing_check_fails_but_the_others_still_run(self):
        marker = self.root / "ran-after"
        r = self.run_check(
            {
                "check:generated:a": "exit 3",
                "check:generated:b": f"touch '{marker}'",
            }
        )
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertTrue(marker.exists(), "the check after the failing one did not run")
        self.assertIn("check:generated:a", r.stderr)
        self.assertIn("exit 3", r.stderr)

    def test_missing_package_json_fails(self):
        r = subprocess.run(
            ["node", str(SCRIPT), "--root", str(self.root)], capture_output=True, text=True, timeout=60
        )
        self.assertEqual(r.returncode, 1)
        self.assertIn("package.json", r.stderr)


if __name__ == "__main__":
    unittest.main()
