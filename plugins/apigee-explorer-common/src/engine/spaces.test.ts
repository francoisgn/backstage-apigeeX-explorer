import fs from 'node:fs';
import path from 'node:path';
import { parseSpaces, SpacesDocument } from '../contracts';
import {
  InvalidSpacePatternError,
  resolveSpaceLayers,
  resolveSpaces,
  SpaceClaimLayer,
} from './spaces';

// Spaces resolver (issue #16, ADR 0004 section 3, ADR 0005 section 1). The inventory is the 40 proxies of the
// synthetic organisation of fixtures/apigee; the Spaces below are made up for it (the fixtures hold raw Apigee
// responses and no spaces.json, see fixtures/README.md), so the expected mapping is written by hand, not computed.

const FIXTURES = path.resolve(__dirname, '../../../../fixtures/apigee');
const snapshot = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected/snapshot.json'), 'utf8'),
);
const PROXIES: string[] = snapshot.proxies.map((p: { name: string }) => p.name);

type SpaceInput = {
  id: string;
  names?: string[];
  patterns?: string[];
};

function document(spaces: SpaceInput[]): SpacesDocument {
  const result = parseSpaces({
    schemaVersion: '1.0',
    spaces: spaces.map(s => ({
      id: s.id,
      title: s.id,
      owner: 'group:default/team',
      ...(s.names ? { proxies: s.names.map(name => ({ name })) } : {}),
      ...(s.patterns ? { proxyPatterns: s.patterns } : {}),
    })),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
}

const FIXTURE_SPACES: SpaceInput[] = [
  {
    id: 'sales',
    names: ['orders-api', 'checkout-api', 'partner-sync-api'],
    patterns: ['carts-*', 'coupons-*', 'promotions-*', 'legacy-*'],
  },
  {
    id: 'payments',
    names: ['payments-api', 'refunds-api'],
    patterns: [
      'billing-*',
      'invoices-*',
      'taxes-*',
      'currencies-*',
      'pric*-api',
    ],
  },
  {
    id: 'fulfilment',
    names: ['shipping-api', 'tracking-api', 'partner-sync-api'],
    patterns: [
      'warehouse-*',
      'suppliers-*',
      'fulfilment-*',
      'inventory-*',
      'returns-*',
    ],
  },
  {
    id: 'customers',
    names: ['customers-api', 'accounts-api', 'identity-api', 'loyalty-api'],
    patterns: ['addresses-*', 'wishlists-*'],
  },
  {
    id: 'discovery',
    patterns: [
      'catalog-*',
      'search-*',
      'reviews-*',
      'ratings-*',
      'recommendations-*',
    ],
  },
  { id: 'reporting', patterns: ['*-reports-api'] },
  { id: 'finance', names: ['retired-reports-api'], patterns: ['quarterly-*'] },
  { id: 'empty', patterns: ['ghost-*'] },
];

const EXPECTED_BY_SPACE: Record<string, string[]> = {
  customers: [
    'accounts-api',
    'addresses-api',
    'customers-api',
    'identity-api',
    'loyalty-api',
    'wishlists-api',
  ],
  discovery: [
    'catalog-api',
    'ratings-api',
    'recommendations-api',
    'reviews-api',
    'search-api',
  ],
  empty: [],
  finance: ['retired-reports-api'],
  fulfilment: [
    'fulfilment-api',
    'inventory-api',
    'returns-api',
    'shipping-api',
    'suppliers-api',
    'tracking-api',
    'warehouse-api',
  ],
  payments: [
    'billing-api',
    'currencies-api',
    'invoices-api',
    'payments-api',
    'pricing-api',
    'refunds-api',
    'taxes-api',
  ],
  reporting: [],
  sales: [
    'carts-api',
    'checkout-api',
    'coupons-api',
    'legacy-orders-api',
    'orders-api',
    'promotions-api',
  ],
};

const EXPECTED_UNASSIGNED = [
  'flaky-api',
  'internal-tools-api',
  'new-api',
  'notifications-api',
  'sandbox-api',
  'undeployed-api',
];

function byId(result: ReturnType<typeof resolveSpaces>) {
  return Object.fromEntries(result.bySpace.map(s => [s.id, s.proxies]));
}

describe('resolveSpaces on the fixture organisation', () => {
  const result = resolveSpaces(document(FIXTURE_SPACES), PROXIES);

  it('has the 40 proxies of the fixture inventory', () => {
    expect(PROXIES).toHaveLength(40);
  });

  it('maps every proxy to its Space, by name or by pattern', () => {
    expect(byId(result)).toEqual(EXPECTED_BY_SPACE);
  });

  it('lists the proxies matched by nothing as unassigned', () => {
    expect(result.unassigned).toEqual(EXPECTED_UNASSIGNED);
  });

  it('reports a conflict by names and a conflict by patterns, with both ids, assigned to neither', () => {
    expect(result.conflicts).toEqual([
      {
        proxy: 'partner-sync-api',
        spaces: ['fulfilment', 'sales'],
        layer: 'name',
        claims: [
          { space: 'fulfilment', source: 'name' },
          { space: 'sales', source: 'name' },
        ],
      },
      {
        proxy: 'quarterly-reports-api',
        spaces: ['finance', 'reporting'],
        layer: 'pattern',
        claims: [
          { space: 'finance', source: 'pattern', detail: 'quarterly-*' },
          { space: 'reporting', source: 'pattern', detail: '*-reports-api' },
        ],
      },
    ]);
    const placed = result.bySpace.flatMap(s => s.proxies);
    expect(placed).not.toContain('partner-sync-api');
    expect(placed).not.toContain('quarterly-reports-api');
    expect(result.unassigned).not.toContain('partner-sync-api');
  });

  it('places every proxy exactly once: a Space, unassigned or a conflict', () => {
    const all = [
      ...result.bySpace.flatMap(s => s.proxies),
      ...result.unassigned,
      ...result.conflicts.map(c => c.proxy),
    ];
    expect([...all].sort()).toEqual([...PROXIES].sort());
  });

  it('an explicit name wins over a pattern of another Space, without a conflict', () => {
    // retired-reports-api: named in finance, matched by `*-reports-api` of reporting
    expect(byId(result).finance).toEqual(['retired-reports-api']);
    expect(result.conflicts.map(c => c.proxy)).not.toContain(
      'retired-reports-api',
    );
  });

  it('warns about a pattern that matches nothing, without failing', () => {
    expect(result.warnings).toEqual([
      { code: 'pattern-matches-nothing', space: 'empty', pattern: 'ghost-*' },
    ]);
  });

  it('returns a Space with no proxy at all (it still gets a tab)', () => {
    expect(result.bySpace.find(s => s.id === 'empty')).toEqual({
      id: 'empty',
      declared: true,
      proxies: [],
    });
    const bare = resolveSpaces(document([{ id: 'bare' }]), ['a-api']);
    expect(bare.bySpace).toEqual([{ id: 'bare', declared: true, proxies: [] }]);
    expect(bare.unassigned).toEqual(['a-api']);
    expect(bare.warnings).toEqual([]);
  });
});

describe('resolveSpaces: precedence inside spaces.json', () => {
  it('a name in A and a pattern of B: A, no conflict', () => {
    const result = resolveSpaces(
      document([
        { id: 'a', names: ['x-api'] },
        { id: 'b', patterns: ['x-*'] },
      ]),
      ['x-api'],
    );
    expect(byId(result)).toEqual({ a: ['x-api'], b: [] });
    expect(result.conflicts).toEqual([]);
  });

  it('a pattern of A and a pattern of B: a conflict, in neither', () => {
    const result = resolveSpaces(
      document([
        { id: 'a', patterns: ['x-*'] },
        { id: 'b', patterns: ['*-api'] },
      ]),
      ['x-api', 'y-api'],
    );
    expect(byId(result)).toEqual({ a: [], b: ['y-api'] });
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({
      proxy: 'x-api',
      spaces: ['a', 'b'],
    });
  });

  it('two patterns of the same Space are not a conflict', () => {
    const result = resolveSpaces(
      document([{ id: 'a', patterns: ['x-*', '*-api'] }]),
      ['x-api'],
    );
    expect(byId(result)).toEqual({ a: ['x-api'] });
    expect(result.conflicts).toEqual([]);
  });

  it('a name listed twice in the same Space is not a conflict', () => {
    const result = resolveSpaces(
      document([{ id: 'a', names: ['x-api', 'x-api'] }]),
      ['x-api'],
    );
    expect(byId(result)).toEqual({ a: ['x-api'] });
    expect(result.conflicts).toEqual([]);
  });

  it('a proxy listed twice in the inventory is placed once', () => {
    const result = resolveSpaces(document([{ id: 'a', names: ['x-api'] }]), [
      'x-api',
      'x-api',
    ]);
    expect(byId(result)).toEqual({ a: ['x-api'] });
  });

  it('ignores names and patterns that match no proxy of the inventory', () => {
    const result = resolveSpaces(
      document([{ id: 'a', names: ['gone-api'], patterns: ['x-*'] }]),
      ['y-api'],
    );
    expect(byId(result)).toEqual({ a: [] });
    expect(result.unassigned).toEqual(['y-api']);
    expect(result.warnings).toEqual([
      { code: 'pattern-matches-nothing', space: 'a', pattern: 'x-*' },
    ]);
  });

  it('matches names and patterns exactly: case-sensitive', () => {
    const result = resolveSpaces(
      document([{ id: 'a', names: ['X-api'], patterns: ['Y-*'] }]),
      ['x-api', 'y-api'],
    );
    expect(result.unassigned).toEqual(['x-api', 'y-api']);
  });
});

describe('resolveSpaces: catalog annotations (ADR 0005, second source)', () => {
  const spaces = document([
    { id: 'sales', names: ['orders-api'] },
    { id: 'payments', patterns: ['pay*'] },
  ]);

  it('spaces.json wins over an annotation, per proxy, without a conflict', () => {
    const result = resolveSpaces(
      spaces,
      ['orders-api', 'payments-api'],
      [{ space: 'payments', proxies: ['orders-api', 'payments-api'] }],
    );
    expect(byId(result)).toEqual({
      payments: ['payments-api'],
      sales: ['orders-api'],
    });
    expect(result.conflicts).toEqual([]);
  });

  it('places a proxy unknown to spaces.json by the annotation, in a declared Space', () => {
    const result = resolveSpaces(
      spaces,
      ['orders-api', 'loose-api'],
      [{ space: 'Sales', proxies: ['loose-api'], origin: 'system:default/s' }],
    );
    expect(byId(result).sales).toEqual(['loose-api', 'orders-api']);
    expect(result.unassigned).toEqual([]);
  });

  it('adds a Space known only from annotations, marked undeclared and lowercased', () => {
    const result = resolveSpaces(
      spaces,
      ['n-api'],
      [{ space: 'Platform', proxies: ['n-api'] }],
    );
    expect(result.bySpace.find(s => s.id === 'platform')).toEqual({
      id: 'platform',
      declared: false,
      proxies: ['n-api'],
    });
  });

  it('two annotations naming different Spaces for one proxy are a conflict', () => {
    const result = resolveSpaces(
      spaces,
      ['n-api'],
      [
        { space: 'b', proxies: ['n-api'], origin: 'system:default/b' },
        { space: 'a', proxies: ['n-api'], origin: 'system:default/a' },
      ],
    );
    expect(result.conflicts).toEqual([
      {
        proxy: 'n-api',
        spaces: ['a', 'b'],
        layer: 'annotation',
        claims: [
          { space: 'a', source: 'annotation', detail: 'system:default/a' },
          { space: 'b', source: 'annotation', detail: 'system:default/b' },
        ],
      },
    ]);
    expect(result.unassigned).toEqual([]);
    expect(result.bySpace.flatMap(s => s.proxies)).not.toContain('n-api');
  });

  it('a conflict in spaces.json is not overridden by an annotation', () => {
    const result = resolveSpaces(
      document([
        { id: 'a', names: ['x-api'] },
        { id: 'b', names: ['x-api'] },
      ]),
      ['x-api'],
      [{ space: 'a', proxies: ['x-api'] }],
    );
    expect(result.conflicts.map(c => c.proxy)).toEqual(['x-api']);
    expect(byId(result)).toEqual({ a: [], b: [] });
  });

  it('without annotations the result is the same as with an empty list', () => {
    expect(resolveSpaces(spaces, ['orders-api'])).toEqual(
      resolveSpaces(spaces, ['orders-api'], []),
    );
  });
});

describe('resolveSpaces: determinism', () => {
  const reversed = <T>(items: readonly T[]) => [...items].reverse();
  const annotations = [
    { space: 'platform', proxies: ['notifications-api', 'sandbox-api'] },
    { space: 'payments', proxies: ['orders-api'] },
    { space: 'p2', proxies: ['flaky-api'], origin: 'system:default/p2' },
    { space: 'p1', proxies: ['flaky-api'], origin: 'system:default/p1' },
  ];
  const baseline = resolveSpaces(
    document(FIXTURE_SPACES),
    PROXIES,
    annotations,
  );

  it('gives the same output for inventory, Spaces, names, patterns and annotations in another order', () => {
    const shuffled = reversed(FIXTURE_SPACES).map(s => ({
      ...s,
      names: s.names && reversed(s.names),
      patterns: s.patterns && reversed(s.patterns),
    }));
    const result = resolveSpaces(
      document(shuffled),
      reversed(PROXIES),
      reversed(annotations).map(a => ({ ...a, proxies: reversed(a.proxies) })),
    );
    expect(JSON.stringify(result)).toBe(JSON.stringify(baseline));
  });

  it('is serialisable and does not modify its inputs', () => {
    const doc = document(FIXTURE_SPACES);
    const names = [...PROXIES];
    const before = JSON.stringify([doc, names, annotations]);
    const result = resolveSpaces(doc, names, annotations);
    expect(JSON.stringify([doc, names, annotations])).toBe(before);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });
});

describe('resolveSpaces: bad patterns', () => {
  it('throws, naming the path of the offending pattern, for a document that did not go through parseSpaces', () => {
    const doc = document([{ id: 'a' }, { id: 'b' }]);
    (doc.spaces[1] as any).proxyPatterns = ['ok-*', 'bad?'];
    let error: unknown;
    try {
      resolveSpaces(doc, ['x']);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(InvalidSpacePatternError);
    expect((error as InvalidSpacePatternError).issues.map(i => i.path)).toEqual(
      ['/spaces/1/proxyPatterns/1'],
    );
  });
});

describe('resolveSpaceLayers: a further source is one more layer', () => {
  const layer = (
    id: string,
    claims: Record<string, string[]>,
  ): SpaceClaimLayer => ({
    id,
    claims: new Map(
      Object.entries(claims).map(([proxy, spaces]) => [
        proxy,
        spaces.map(space => ({ space, source: id })),
      ]),
    ),
  });

  it('the first layer with a claim decides; lower layers only fill the gaps', () => {
    const result = resolveSpaceLayers(
      ['a-api', 'b-api', 'c-api'],
      [
        layer('top', { 'a-api': ['one'] }),
        layer('native', { 'a-api': ['two'], 'b-api': ['two'] }),
      ],
      [],
    );
    expect(result.bySpace).toEqual([
      { id: 'one', declared: false, proxies: ['a-api'] },
      { id: 'two', declared: false, proxies: ['b-api'] },
    ]);
    expect(result.unassigned).toEqual(['c-api']);
    expect(result.conflicts).toEqual([]);
  });

  it('a conflict inside the deciding layer stops the fall-through', () => {
    const result = resolveSpaceLayers(
      ['a-api'],
      [
        layer('top', { 'a-api': ['one', 'two'] }),
        layer('low', { 'a-api': ['three'] }),
      ],
      [],
    );
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({
      layer: 'top',
      spaces: ['one', 'two'],
    });
    expect(result.bySpace.flatMap(s => s.proxies)).toEqual([]);
  });
});
