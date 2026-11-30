import { RAW_RESPONSE_SCHEMAS, validateRaw } from './rawSchemas';

describe('raw response schemas (written from the REST reference, strict)', () => {
  it('names the path of an undocumented field', () => {
    const errors = validateRaw('deployments.list', {
      deployments: [
        {
          environment: 'env-dev',
          apiProxy: 'orders-api',
          revision: '1',
          deployStartTime: '1700000000000',
          inventedField: true,
        },
      ],
    });
    expect(errors).toEqual(['$.deployments[0].inventedField: unknown field']);
  });

  it('names the path of a wrong type', () => {
    const errors = validateRaw('targetservers.get', {
      name: 'orders-backend',
      host: 'orders-backend.example',
      port: '443',
    });
    expect(errors).toEqual(['$.port: expected an integer']);
  });

  it('rejects an enum value the reference does not list', () => {
    const errors = validateRaw('targetservers.get', {
      name: 'a',
      host: 'a.example',
      port: 80,
      protocol: 'FTP',
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('$.protocol');
  });

  it('rejects the stats dimension fields the plugin never queries', () => {
    const errors = validateRaw('stats.get', {
      environments: [{ name: 'env-dev', dimensions: [{ nom: 'x' }] }],
    });
    expect(errors).toEqual([
      '$.environments[0].dimensions[0].nom: unknown field',
    ]);
  });

  it('accepts a minimal valid response of every kind', () => {
    const samples: Record<string, unknown> = {
      'environments.list': ['env-dev'],
      'apis.list': { proxies: [{ name: 'orders-api' }] },
      'sharedflows.list': { sharedFlows: [{ name: 'common-auth' }] },
      'deployments.list': { deployments: [] },
      'apis.revisions.get': { name: 'orders-api', revision: '1' },
      'keyvaluemaps.list': [],
      'targetservers.list': ['a'],
      'targetservers.get': { name: 'a', host: 'a.example', port: 443 },
      'flowhooks.list': ['PreProxyFlowHook'],
      'flowhooks.get': { flowHookPoint: 'PreProxyFlowHook' },
      'stats.get': { environments: [{ name: 'env-dev', dimensions: [] }] },
    };
    expect(Object.keys(samples).sort()).toEqual(
      Object.keys(RAW_RESPONSE_SCHEMAS).sort(),
    );
    for (const [kind, sample] of Object.entries(samples)) {
      expect({ kind, errors: validateRaw(kind, sample) }).toEqual({
        kind,
        errors: [],
      });
    }
  });

  it('reports an unknown kind instead of accepting the file', () => {
    expect(validateRaw('nope.get', {})).toEqual([
      '$: no response schema for kind "nope.get"',
    ]);
  });
});
