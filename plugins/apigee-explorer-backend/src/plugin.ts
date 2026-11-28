import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { APIGEE_EXPLORER_PLUGIN_ID } from 'backstage-plugin-apigee-explorer-common';
import { Router } from 'express';

/**
 * Backend plugin of the Apigee explorer (New Backend System).
 *
 * @public
 */
export const apigeeExplorerPlugin = createBackendPlugin({
  pluginId: APIGEE_EXPLORER_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: { httpRouter: coreServices.httpRouter },
      async init({ httpRouter }) {
        const router = Router();
        router.get('/health', (_req, res) => {
          res.json({ status: 'ok' });
        });
        httpRouter.use(router);
      },
    });
  },
});
