import {
  createBackendPlugin,
  type BackendFeature,
} from '@backstage/backend-plugin-api';
import { startTestBackend } from '@backstage/backend-test-utils';
import catalogModuleApigeeExplorer from './index';

describe('catalogModuleApigeeExplorer', () => {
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
