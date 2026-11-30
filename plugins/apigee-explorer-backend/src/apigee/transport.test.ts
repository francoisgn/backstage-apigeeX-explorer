import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { fetchTransport } from './transport';

// The default transport against two servers on the loopback interface of this machine: nothing leaves it.

interface Seen {
  method?: string;
  url?: string;
  authorization?: string;
}

function listen(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ server: http.Server; url: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    seen.push({
      method: req.method,
      url: req.url,
      authorization: req.headers.authorization,
    });
    handler(req, res);
  });
  return new Promise(resolve =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        server,
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        seen,
      }),
    ),
  );
}

const close = (server: http.Server) =>
  new Promise<void>(resolve => server.close(() => resolve()));

describe('fetchTransport', () => {
  it('sends a GET with its headers and returns the status and the whole body, whatever the status', async () => {
    const stub = await listen((_req, res) => {
      res.statusCode = 429;
      res.setHeader('content-type', 'application/json');
      res.end('{"error":{"status":"RESOURCE_EXHAUSTED"}}');
    });
    try {
      const answer = await fetchTransport({
        method: 'GET',
        url: `${stub.url}/v1/organizations/my-org/apis?includeRevisions=true`,
        headers: { Authorization: 'Bearer abc', Accept: 'application/json' },
        signal: new AbortController().signal,
      });
      expect(answer).toEqual({
        status: 429,
        body: '{"error":{"status":"RESOURCE_EXHAUSTED"}}',
      });
      expect(stub.seen).toEqual([
        {
          method: 'GET',
          url: '/v1/organizations/my-org/apis?includeRevisions=true',
          authorization: 'Bearer abc',
        },
      ]);
    } finally {
      await close(stub.server);
    }
  });

  it('never follows a redirect: the credential does not leave for another host', async () => {
    const elsewhere = await listen((_req, res) => res.end('{}'));
    const stub = await listen((_req, res) => {
      res.statusCode = 302;
      res.setHeader('location', `${elsewhere.url}/stolen`);
      res.end();
    });
    try {
      await expect(
        fetchTransport({
          method: 'GET',
          url: `${stub.url}/v1/organizations/my-org/apis`,
          headers: { Authorization: 'Bearer abc' },
          signal: new AbortController().signal,
        }),
      ).rejects.toBeDefined();
      expect(elsewhere.seen).toEqual([]);
    } finally {
      await close(stub.server);
      await close(elsewhere.server);
    }
  });

  it('rejects when the signal aborts', async () => {
    const stub = await listen(() => undefined); // never answers
    const controller = new AbortController();
    try {
      const pending = fetchTransport({
        method: 'GET',
        url: `${stub.url}/v1/organizations/my-org/apis`,
        headers: {},
        signal: controller.signal,
      });
      setTimeout(() => controller.abort(new Error('stop')), 50);
      await expect(pending).rejects.toBeDefined();
    } finally {
      stub.server.closeAllConnections();
      await close(stub.server);
    }
  });
});
