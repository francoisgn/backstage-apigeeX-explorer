import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import request from 'supertest';
import { apigeeExplorerPlugin } from './plugin';

describe('apigeeExplorerPlugin', () => {
  it('registers under the id apigee-explorer and answers GET /health', async () => {
    const { server } = await startTestBackend({
      features: [apigeeExplorerPlugin],
    });

    const res = await request(server).get('/api/apigee-explorer/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('logs one warning and still starts when there is no apigeeExplorer section', async () => {
    const logger = mockServices.logger.mock();
    const { server } = await startTestBackend({
      features: [apigeeExplorerPlugin, logger.factory],
    });

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('not configured'),
    );
    const res = await request(server).get('/api/apigee-explorer/health');
    expect(res.status).toBe(200);
  });

  it('logs each invalid key by name and still starts the rest of the plugin', async () => {
    const logger = mockServices.logger.mock();
    const { server } = await startTestBackend({
      features: [
        apigeeExplorerPlugin,
        logger.factory,
        mockServices.rootConfig.factory({
          data: {
            apigeeExplorer: {
              organizations: [{ name: 'demo-org', environments: ['env-a'] }],
              dormancy: { windows: [120] },
            },
          },
        }),
      ],
    });

    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('apigeeExplorer.dormancy.windows[0]'),
    );
    const res = await request(server).get('/api/apigee-explorer/health');
    expect(res.status).toBe(200);
  });
});
