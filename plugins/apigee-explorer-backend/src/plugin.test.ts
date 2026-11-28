import { startTestBackend } from '@backstage/backend-test-utils';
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
});
