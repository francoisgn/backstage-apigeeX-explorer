#!/usr/bin/env node
'use strict';
// Slot for generated-file checks (issue #8, LOT-002), run by the `node` job of ci.yml and by scripts/local-check.sh
// as `yarn check:generated`.
//
// A generated file kept in the repository (a JSON Schema built from a type, an API report...) gets a check that fails
// when the committed file is stale. Register it as a script of the root package.json named `check:generated:<name>`
// (for example `check:generated:schemas`); this script runs every such script, all of them even when one fails (one run
// gives every finding), and exits 1 if any failed. None registered yet: it says so and exits 0.
//
// Usage: node scripts/generated-check.cjs [--root <dir>]   (default root: the parent of scripts/)
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PREFIX = 'check:generated:';

function parseRoot(argv) {
  const i = argv.indexOf('--root');
  if (i === -1) return path.resolve(__dirname, '..');
  if (!argv[i + 1]) {
    process.stderr.write('generated-check: --root needs a directory\n');
    process.exit(64);
  }
  return path.resolve(argv[i + 1]);
}

const root = parseRoot(process.argv.slice(2));
const manifest = path.join(root, 'package.json');
let scripts;
try {
  scripts = JSON.parse(fs.readFileSync(manifest, 'utf8')).scripts || {};
} catch (err) {
  process.stderr.write(`generated-check: cannot read ${manifest}: ${err.message}\n`);
  process.exit(1);
}

const names = Object.keys(scripts).filter(name => name.startsWith(PREFIX));
if (names.length === 0) {
  process.stdout.write(`generated-check: no generated-file check registered (scripts named ${PREFIX}*)\n`);
  process.exit(0);
}

const env = {
  ...process.env,
  PATH: [path.join(root, 'node_modules', '.bin'), process.env.PATH || ''].join(path.delimiter),
};
const failed = [];
for (const name of names) {
  process.stdout.write(`\n--> ${name}: ${scripts[name]}\n`);
  const res = spawnSync(scripts[name], { cwd: root, env, shell: true, stdio: 'inherit' });
  if (res.status !== 0) {
    failed.push(`${name} (${res.status === null ? `signal ${res.signal}` : `exit ${res.status}`})`);
  }
}

if (failed.length > 0) {
  process.stderr.write(`\ngenerated-check: stale or failing generated files: ${failed.join(', ')}\n`);
  process.exit(1);
}
process.stdout.write(`\ngenerated-check: ${names.length} check(s) passed\n`);
