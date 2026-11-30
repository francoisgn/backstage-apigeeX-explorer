import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CONTRACT_SCHEMA_FILES } from './index';
import { REPO_ROOT, SCHEMAS_DIR } from './testExamples';

// `yarn schemas:generate` and `yarn schemas:check` run scripts/schemas.cjs through the Backstage CLI's Node
// transform (the sources are TypeScript). The tests call it the same way, on a temporary output folder.
const script = path.join(REPO_ROOT, 'scripts', 'schemas.cjs');
const transform = path.join(
  path.dirname(require.resolve('@backstage/cli/package.json')),
  'config',
  'nodeTransform.cjs',
);

function run(mode: string, outDir: string) {
  return spawnSync(
    process.execPath,
    ['--require', transform, script, mode, '--out-dir', outDir],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 120_000,
    },
  );
}

describe('scripts/schemas.cjs', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schemas-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('generate writes both files, and check then passes', () => {
    const generate = run('generate', dir);
    expect(generate.status).toBe(0);
    for (const file of Object.values(CONTRACT_SCHEMA_FILES)) {
      expect(fs.readFileSync(path.join(dir, file), 'utf8')).toBe(
        fs.readFileSync(path.join(SCHEMAS_DIR, file), 'utf8'),
      );
    }
    const check = run('check', dir);
    expect(check.status).toBe(0);
    expect(check.stdout).toContain('up to date');
  });

  it('check exits 1 and prints the diff when a committed schema is stale', () => {
    run('generate', dir);
    const target = path.join(dir, CONTRACT_SCHEMA_FILES.spaces);
    fs.writeFileSync(
      target,
      fs.readFileSync(target, 'utf8').replace('"title"', '"titel"'),
    );
    const check = run('check', dir);
    expect(check.status).toBe(1);
    const output = check.stdout + check.stderr;
    expect(output).toContain(CONTRACT_SCHEMA_FILES.spaces);
    expect(output).toContain('-');
    expect(output).toContain('"titel"');
    expect(output).toContain('schemas:generate');
  });

  it('check exits 1 when a committed schema is missing', () => {
    run('generate', dir);
    fs.rmSync(path.join(dir, CONTRACT_SCHEMA_FILES.desiredState));
    const check = run('check', dir);
    expect(check.status).toBe(1);
    expect(check.stdout + check.stderr).toContain('missing');
  });

  it('check exits 1 on a stray committed schema no contract generates', () => {
    run('generate', dir);
    fs.writeFileSync(path.join(dir, 'old.schema.json'), '{}\n');
    const check = run('check', dir);
    expect(check.status).toBe(1);
    expect(check.stdout + check.stderr).toContain('old.schema.json');
  });

  it('refuses an unknown mode', () => {
    expect(run('frobnicate', dir).status).not.toBe(0);
  });
});
