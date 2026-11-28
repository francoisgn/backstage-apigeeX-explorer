import { createBackendModule } from '@backstage/backend-plugin-api';

/**
 * Optional catalog module: will register the Apigee EntityProvider (ADR 0005).
 *
 * @public
 */
export const catalogModuleApigeeExplorer = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'apigee-explorer',
  register(reg) {
    reg.registerInit({
      deps: {},
      async init() {},
    });
  },
});
