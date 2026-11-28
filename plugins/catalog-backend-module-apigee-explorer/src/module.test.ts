import {
  createBackendPlugin,
  type BackendFeature,
} from '@backstage/backend-plugin-api';
import { startTestBackend } from '@backstage/backend-test-utils';
import catalogModuleApigeeExplorer from './index';

// `getRegistrations` is not part of the public typings of BackendFeature; it is what the backend app reads to wire a
// module, so it is the only way to assert which plugin the module attaches to (a startTestBackend run alone cannot
// tell `catalog` from another id).
type ModuleRegistration = { type: string; pluginId: string; moduleId: string };
const registrationsOf = (feature: BackendFeature): ModuleRegistration[] =>
  (
    feature as unknown as { getRegistrations(): ModuleRegistration[] }
  ).getRegistrations();

describe('catalogModuleApigeeExplorer', () => {
  it('attaches to the catalog plugin as the apigee-explorer module', () => {
    expect(registrationsOf(catalogModuleApigeeExplorer)).toEqual([
      expect.objectContaining({
        pluginId: 'catalog',
        moduleId: 'apigee-explorer',
      }),
    ]);
  });

  it('is a module of the catalog plugin and starts with it', async () => {
    const catalogStub = createBackendPlugin({
      pluginId: 'catalog',
      register(env) {
        env.registerInit({ deps: {}, async init() {} });
      },
    });

    const feature: BackendFeature = catalogModuleApigeeExplorer;
    const backend = await startTestBackend({
      features: [catalogStub, feature],
    });

    expect(backend.server).toBeDefined();
    await backend.stop();
  });
});
