import fs from 'node:fs';
import path from 'node:path';
import type { Matrix, MatrixRow } from '../api';
import type { Deployment, ObservedSnapshot } from '../model';
import { buildMatrix } from './matrix';

// Tests of the matrix builder (issue #17, ADR 0004 section 4). The golden file `matrix.golden.json` is the matrix of
// the LOT-005 fixture snapshot in the configured order of its three environments; it was checked row by row against
// `fixtures/apigee/expected/snapshot.json` by an independent script, and is reviewed in the PR.

const FIXTURES = path.resolve(__dirname, '../../../../fixtures/apigee');
const snapshot: ObservedSnapshot = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected/snapshot.json'), 'utf8'),
);
const ENVS = ['env-dev', 'env-test', 'env-prod'];

const empty: ObservedSnapshot = {
  organization: 'my-org',
  collectedAt: '2026-11-30T12:00:00.000Z',
  coverage: 'complete',
  unlisted: [],
  proxies: [],
  sharedFlows: [],
  deployments: [],
  revisionInfo: [],
  organizationKeyValueMaps: [],
  proxyKeyValueMaps: [],
  environments: [],
};

const dep = (
  name: string,
  environment: string,
  revision: string,
  extra: Partial<Deployment> = {},
): Deployment => ({ kind: 'proxy', name, environment, revision, ...extra });

/** A snapshot with one listed proxy `p` and the given environments collected. */
function small(
  deployments: Deployment[],
  collected: string[] = ENVS,
  overrides: Partial<ObservedSnapshot> = {},
): ObservedSnapshot {
  return {
    ...empty,
    proxies: [{ name: 'p', revisions: ['1'] }],
    deployments,
    environments: collected.map(environment => ({
      environment,
      targetServers: [],
      flowHooks: [],
      keyValueMaps: [],
    })),
    ...overrides,
  };
}

const row = (m: Matrix, name: string, kind = 'proxy'): MatrixRow => {
  const r = m.rows.find(x => x.name === name && x.kind === kind);
  if (!r) throw new Error(`no row ${kind} ${name}`);
  return r;
};

describe('buildMatrix on the fixture snapshot', () => {
  it('equals the reviewed golden matrix', () => {
    const golden = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'matrix.golden.json'), 'utf8'),
    );
    expect(buildMatrix(snapshot, ENVS)).toEqual(golden);
  });

  it('has one row per listed proxy and shared flow, and one cell per configured environment in order', () => {
    const m = buildMatrix(snapshot, ENVS);
    expect(m.rows.filter(r => r.kind === 'proxy')).toHaveLength(
      snapshot.proxies.length,
    );
    expect(m.rows.filter(r => r.kind === 'sharedFlow')).toHaveLength(
      snapshot.sharedFlows.length,
    );
    for (const r of m.rows)
      expect(r.cells.map(c => c.environment)).toEqual(ENVS);
    expect(m.environments.map(e => e.name)).toEqual(ENVS);
  });

  it('shows a proxy deployed nowhere with every cell absent', () => {
    const r = row(buildMatrix(snapshot, ENVS), 'undeployed-api');
    expect(r.cells.map(c => c.status)).toEqual(['absent', 'absent', 'absent']);
    expect(r.revisionSkew).toBe(false);
  });

  it('agrees with the deployments of the snapshot, cell by cell (independent derivation)', () => {
    const m = buildMatrix(snapshot, ENVS);
    for (const r of m.rows) {
      for (const c of r.cells) {
        const expected = snapshot.deployments
          .filter(
            d =>
              d.kind === r.kind &&
              d.name === r.name &&
              d.environment === c.environment,
          )
          .map(d => d.revision)
          .sort();
        const actual =
          c.status === 'deployed'
            ? c.revisions.map(x => x.revision).sort()
            : [];
        expect(actual).toEqual(expected);
      }
    }
  });

  it('is deterministic and does not modify the snapshot', () => {
    const before = JSON.stringify(snapshot);
    expect(buildMatrix(snapshot, ENVS)).toEqual(buildMatrix(snapshot, ENVS));
    expect(JSON.stringify(snapshot)).toBe(before);
  });
});

describe('revision skew', () => {
  it('is true for revision 7 in one environment and 5 in another', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '7'), dep('p', 'env-b', '5')]),
      ['env-a', 'env-b'],
    );
    expect(row(m, 'p').revisionSkew).toBe(true);
  });

  it('is false when every deployed environment runs the same revision', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '7'), dep('p', 'env-b', '7')]),
      ['env-a', 'env-b'],
    );
    expect(row(m, 'p').revisionSkew).toBe(false);
  });

  it('ignores absent and unknown cells', () => {
    const m = buildMatrix(small([dep('p', 'env-a', '7')], ['env-a', 'env-b']), [
      'env-a',
      'env-b',
      'env-c',
    ]);
    const r = row(m, 'p');
    expect(r.cells.map(c => c.status)).toEqual([
      'deployed',
      'absent',
      'unknown',
    ]);
    expect(r.revisionSkew).toBe(false);
  });

  it('compares revisions as opaque strings, not as numbers', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '7'), dep('p', 'env-b', '07')]),
      ['env-a', 'env-b'],
    );
    expect(row(m, 'p').revisionSkew).toBe(true);
  });

  it('is true when two different revisions are deployed in a single environment', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '7'), dep('p', 'env-a', '8')]),
      ['env-a'],
    );
    expect(row(m, 'p').revisionSkew).toBe(true);
  });

  it('applies to shared flows too', () => {
    const s = small([
      { kind: 'sharedFlow', name: 'f', environment: 'env-a', revision: '1' },
      { kind: 'sharedFlow', name: 'f', environment: 'env-b', revision: '2' },
    ]);
    s.sharedFlows = [{ name: 'f', revisions: ['1', '2'] }];
    expect(
      row(buildMatrix(s, ['env-a', 'env-b']), 'f', 'sharedFlow').revisionSkew,
    ).toBe(true);
  });

  it('is true for the fixture proxy that runs two revisions in different environments', () => {
    const skewed = new Set(
      buildMatrix(snapshot, ENVS)
        .rows.filter(r => r.revisionSkew)
        .map(r => `${r.kind}:${r.name}`),
    );
    expect(skewed.has('proxy:orders-api')).toBe(true);
    expect(skewed.size).toBeGreaterThan(0);
  });
});

describe('cells', () => {
  it('reports both revisions of a proxy deployed twice in one environment, lowest first', () => {
    const m = buildMatrix(
      small([
        dep('p', 'env-a', '10', {
          deployStartTime: '2026-11-02T00:00:00.000Z',
        }),
        dep('p', 'env-a', '9', { deployStartTime: '2026-11-01T00:00:00.000Z' }),
      ]),
      ['env-a'],
    );
    expect(row(m, 'p').cells[0]).toEqual({
      environment: 'env-a',
      status: 'deployed',
      revisions: [
        { revision: '9', deployStartTime: '2026-11-01T00:00:00.000Z' },
        { revision: '10', deployStartTime: '2026-11-02T00:00:00.000Z' },
      ],
    });
  });

  it('keeps a missing deployStartTime missing, never a date', () => {
    const m = buildMatrix(small([dep('p', 'env-a', '3')]), ['env-a']);
    const cell = row(m, 'p').cells[0];
    if (cell.status !== 'deployed') throw new Error('expected deployed');
    expect(cell.revisions).toEqual([{ revision: '3' }]);
    expect('deployStartTime' in cell.revisions[0]).toBe(false);
    expect(JSON.stringify(m)).not.toContain('1970');
  });

  it('marks a configured environment missing from the snapshot as unknown, not absent', () => {
    const m = buildMatrix(small([dep('p', 'env-a', '3')], ['env-a']), [
      'env-a',
      'env-b',
    ]);
    expect(row(m, 'p').cells[1]).toEqual({
      environment: 'env-b',
      status: 'unknown',
      reason: 'environment-not-collected',
    });
    expect(m.environments[1]).toEqual({ name: 'env-b', collected: false });
  });

  it('shows an observed deployment even when its environment resources were not collected', () => {
    const m = buildMatrix(small([dep('p', 'env-b', '3')], ['env-a']), [
      'env-a',
      'env-b',
    ]);
    expect(row(m, 'p').cells[1].status).toBe('deployed');
  });

  it('ignores deployments in environments that are not configured', () => {
    const m = buildMatrix(small([dep('p', 'env-x', '3')], ['env-a']), [
      'env-a',
    ]);
    expect(row(m, 'p').cells).toEqual([
      { environment: 'env-a', status: 'absent' },
    ]);
    expect(row(m, 'p').revisionSkew).toBe(false);
  });

  it('lists the shared flows and target servers of the deployed revision metadata', () => {
    const s = small([dep('p', 'env-a', '2')], ['env-a'], {
      revisionInfo: [
        {
          proxy: 'p',
          revision: '2',
          sharedFlows: ['sf-b', 'sf-a'],
          targetServers: ['ts-1'],
        },
        { proxy: 'p', revision: '1', sharedFlows: ['other'] },
      ],
    });
    const cell = row(buildMatrix(s, ['env-a']), 'p').cells[0];
    expect(cell).toMatchObject({
      sharedFlows: ['sf-a', 'sf-b'],
      targetServers: ['ts-1'],
    });
  });

  it('omits a resource list the API did not fill instead of showing it empty', () => {
    const s = small([dep('p', 'env-a', '2')], ['env-a'], {
      revisionInfo: [{ proxy: 'p', revision: '2', sharedFlows: [] }],
    });
    const cell = row(buildMatrix(s, ['env-a']), 'p').cells[0];
    expect(cell).toMatchObject({ sharedFlows: [] });
    expect('targetServers' in cell).toBe(false);
    const none = row(
      buildMatrix(small([dep('p', 'env-a', '2')], ['env-a']), ['env-a']),
      'p',
    ).cells[0];
    expect('sharedFlows' in none).toBe(false);
  });

  it('unions the resources of two deployed revisions only when both filled the list', () => {
    const s = small(
      [dep('p', 'env-a', '1'), dep('p', 'env-a', '2')],
      ['env-a'],
      {
        revisionInfo: [
          { proxy: 'p', revision: '1', targetServers: ['t1'] },
          { proxy: 'p', revision: '2' },
        ],
      },
    );
    const cell = row(buildMatrix(s, ['env-a']), 'p').cells[0];
    expect('targetServers' in cell).toBe(false);
  });
});

describe('environments (columns)', () => {
  it('follows the configured order, not the snapshot order nor any name', () => {
    const m = buildMatrix(
      small([dep('p', 'prod', '1'), dep('p', 'dev', '2')], ['dev', 'prod']),
      ['prod', 'dev'],
    );
    expect(m.environments.map(e => e.name)).toEqual(['prod', 'dev']);
    expect(row(m, 'p').cells.map(c => c.environment)).toEqual(['prod', 'dev']);
  });

  it('treats prototype-like names as plain names', () => {
    const names = ['__proto__', 'constructor', 'toString'];
    const m = buildMatrix(
      small(
        [dep('p', '__proto__', '1'), dep('constructor', 'toString', '2')],
        names,
        {
          proxies: [
            { name: 'p', revisions: ['1'] },
            { name: 'constructor', revisions: ['2'] },
          ],
        },
      ),
      names,
    );
    expect(row(m, 'p').cells.map(c => c.status)).toEqual([
      'deployed',
      'absent',
      'absent',
    ]);
    expect(row(m, 'constructor').cells.map(c => c.status)).toEqual([
      'absent',
      'absent',
      'deployed',
    ]);
  });

  it('keeps the first of a duplicated configured name', () => {
    const m = buildMatrix(small([dep('p', 'env-a', '1')]), ['env-a', 'env-a']);
    expect(m.environments.map(e => e.name)).toEqual(['env-a']);
    expect(row(m, 'p').cells).toHaveLength(1);
  });

  it('gives the resources of each collected environment, names only', () => {
    const m = buildMatrix(snapshot, ENVS);
    const dev = snapshot.environments.find(e => e.environment === 'env-dev')!;
    expect(m.environments[0]).toEqual({
      name: 'env-dev',
      collected: true,
      resources: {
        targetServers: dev.targetServers.map(t => t.name).sort(),
        flowHooks: dev.flowHooks,
        keyValueMaps: [...dev.keyValueMaps].sort(),
      },
    });
    expect(m.organizationKeyValueMaps).toEqual(
      [...snapshot.organizationKeyValueMaps].sort(),
    );
  });

  it('gives the proxy-scope key value maps of a proxy row only', () => {
    const m = buildMatrix(snapshot, ENVS);
    expect(row(m, 'orders-api').proxyKeyValueMaps).toEqual([
      'orders-cache-config',
    ]);
    expect(row(m, 'undeployed-api').proxyKeyValueMaps).toEqual([]);
    expect(
      'proxyKeyValueMaps' in m.rows.find(r => r.kind === 'sharedFlow')!,
    ).toBe(false);
  });

  it('gives an empty column list for an empty configuration', () => {
    const m = buildMatrix(snapshot, []);
    expect(m.environments).toEqual([]);
    expect(m.rows.every(r => r.cells.length === 0 && !r.revisionSkew)).toBe(
      true,
    );
  });
});

describe('empty and partial snapshots', () => {
  it('returns an empty matrix for an empty snapshot, without throwing', () => {
    expect(buildMatrix(empty, ENVS)).toEqual({
      organization: 'my-org',
      collectedAt: '2026-11-30T12:00:00.000Z',
      coverage: 'complete',
      unlisted: [],
      environments: ENVS.map(name => ({ name, collected: false })),
      organizationKeyValueMaps: [],
      rows: [],
    });
  });

  it('copies a partial coverage and the unlisted proxies, never reading it as complete', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '1'), dep('ghost', 'env-a', '4')], ['env-a'], {
        coverage: 'partial',
        unlisted: ['ghost'],
      }),
      ['env-a', 'env-b'],
    );
    expect(m.coverage).toBe('partial');
    expect(m.unlisted).toEqual(['ghost']);
  });

  it('adds a row for a proxy named by a deployment but missing from the list, flagged not listed', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '1'), dep('ghost', 'env-a', '4')], ['env-a'], {
        coverage: 'partial',
        unlisted: ['ghost'],
      }),
      ['env-a'],
    );
    expect(row(m, 'ghost')).toMatchObject({ listed: false });
    expect(row(m, 'ghost').cells[0].status).toBe('deployed');
    expect(row(m, 'p').listed).toBe(true);
  });

  it('turns an absent cell into unknown when the inventory is partial', () => {
    const m = buildMatrix(
      small([dep('p', 'env-a', '1')], ['env-a', 'env-b'], {
        coverage: 'partial',
        unlisted: ['ghost'],
      }),
      ['env-a', 'env-b'],
    );
    expect(row(m, 'p').cells).toEqual([
      {
        environment: 'env-a',
        status: 'deployed',
        revisions: [{ revision: '1' }],
      },
      {
        environment: 'env-b',
        status: 'unknown',
        reason: 'inventory-incomplete',
      },
    ]);
  });

  it('keeps environment-not-collected as the reason when both apply', () => {
    const m = buildMatrix(
      small([], ['env-a'], { coverage: 'partial', unlisted: ['g'] }),
      ['env-b'],
    );
    expect(row(m, 'p').cells[0]).toMatchObject({
      status: 'unknown',
      reason: 'environment-not-collected',
    });
  });

  it('keeps an absent cell absent when the snapshot is complete', () => {
    const m = buildMatrix(small([], ['env-a']), ['env-a']);
    expect(row(m, 'p').cells[0].status).toBe('absent');
  });
});

describe('spaces assignment', () => {
  const s = small([dep('p', 'env-a', '1')], ['env-a'], {
    proxies: [
      { name: 'p', revisions: ['1'] },
      { name: 'q', revisions: ['1'] },
      { name: 'r', revisions: ['1'] },
      { name: 'c', revisions: ['1'] },
    ],
  });

  it('gives no space field without an assignment', () => {
    const m = buildMatrix(s, ['env-a']);
    expect(m.rows.every(r => !('space' in r))).toBe(true);
  });

  it('marks assigned, unassigned and conflicting proxies', () => {
    const m = buildMatrix(s, ['env-a'], {
      bySpace: { 'space-1': ['p', 'q'], 'space-2': ['r'] },
      conflicts: [{ proxy: 'c', spaces: ['space-1', 'space-2'] }],
    });
    expect(row(m, 'p').space).toEqual({ status: 'assigned', space: 'space-1' });
    expect(row(m, 'r').space).toEqual({ status: 'assigned', space: 'space-2' });
    expect(row(m, 'c').space).toEqual({
      status: 'conflict',
      spaces: ['space-1', 'space-2'],
    });
    const none = buildMatrix(s, ['env-a'], { bySpace: {} });
    expect(row(none, 'p').space).toEqual({ status: 'unassigned' });
  });

  it('treats a proxy listed under two spaces as a conflict, never picks one', () => {
    const m = buildMatrix(s, ['env-a'], {
      bySpace: { b: ['p'], a: ['p'] },
    });
    expect(row(m, 'p').space).toEqual({
      status: 'conflict',
      spaces: ['a', 'b'],
    });
  });

  it('does not change the order of the rows or the cells', () => {
    const plain = buildMatrix(s, ['env-a']);
    const withSpaces = buildMatrix(s, ['env-a'], { bySpace: { x: ['q'] } });
    expect(withSpaces.rows.map(r => r.name)).toEqual(
      plain.rows.map(r => r.name),
    );
    expect(withSpaces.rows.map(r => r.cells)).toEqual(
      plain.rows.map(r => r.cells),
    );
  });

  it('does not give a space to a shared flow', () => {
    const m = buildMatrix(snapshot, ENVS, { bySpace: {} });
    expect(
      m.rows.filter(r => r.kind === 'sharedFlow').every(r => !('space' in r)),
    ).toBe(true);
  });
});

describe('performance', () => {
  const synthetic = (proxies: number, envs: string[]): ObservedSnapshot => {
    const deployments: Deployment[] = [];
    for (let i = 0; i < proxies; i++)
      for (const e of envs)
        deployments.push(dep(`proxy-${i}`, e, String(i % 9)));
    return small(deployments, envs, {
      proxies: Array.from({ length: proxies }, (_, i) => ({
        name: `proxy-${i}`,
        revisions: ['1'],
      })),
    });
  };
  const time = (s: ObservedSnapshot, envs: string[]): number => {
    const t0 = performance.now();
    buildMatrix(s, envs);
    return performance.now() - t0;
  };

  it('builds 6,000 deployments within the time bound', () => {
    const envs = ['e1', 'e2', 'e3'];
    const s = synthetic(2000, envs);
    expect(s.deployments).toHaveLength(6000);
    expect(time(s, envs)).toBeLessThan(1000);
  });

  it('scales linearly: 8 times the deployments take far less than 64 times as long', () => {
    const envs = ['e1', 'e2', 'e3', 'e4'];
    const small1 = synthetic(1500, envs);
    const big = synthetic(12000, envs);
    time(small1, envs); // warm-up
    const best = (s: ObservedSnapshot) =>
      Math.min(time(s, envs), time(s, envs), time(s, envs));
    const t1 = Math.max(best(small1), 0.5);
    expect(best(big) / t1).toBeLessThan(30);
  });
});
