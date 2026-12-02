import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ApigeeAuthError, ApigeeRequestError } from './errors';
import { ApigeeHttp } from './http';
import { RateLimiter } from './rateLimiter';
import { apigeeRequest } from './requests';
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

  it('through the HTTP layer, a refused redirect is one attempt and a typed error, not three retries', async () => {
    const elsewhere = await listen((_req, res) => res.end('{}'));
    const stub = await listen((_req, res) => {
      res.statusCode = 302;
      res.setHeader('location', `${elsewhere.url}/stolen`);
      res.end();
    });
    try {
      const clock = { now: () => Date.now(), sleep: async () => undefined };
      const layer = new ApigeeHttp({
        baseUrl: stub.url,
        transport: fetchTransport, // the real one: the rejection is the one `fetch` raises
        tokenProvider: async () => 'tok',
        limiter: new RateLimiter(1000, clock),
        clock,
        random: () => 0,
        requestTimeoutMs: 5_000,
        maxAttempts: 3,
        backoffBaseMs: 1,
        backoffMaxMs: 1,
      });
      const error: any = await layer
        .getJson(apigeeRequest.environmentsList('my-org'))
        .catch((e): any => e);
      expect(error).toBeInstanceOf(ApigeeRequestError);
      expect(error.attempts).toBe(1);
      expect(error.message).toMatch(/redirect/i);
      expect(stub.seen).toHaveLength(1);
      expect(elsewhere.seen).toEqual([]);
    } finally {
      await close(stub.server);
      await close(elsewhere.server);
    }
  });

  it('an error whose text mentions a redirect, but is not one, stays a retryable network error', async () => {
    // what `fetch` raises for an unknown host, with "redirect" in the host name (a DNS lookup is not made: fetch is replaced)
    const dnsError = Object.assign(new TypeError('fetch failed'), {
      cause: new Error('getaddrinfo ENOTFOUND redirect.example'),
    });
    const spy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(dnsError);
    try {
      await expect(
        fetchTransport({
          method: 'GET',
          url: 'https://redirect.example/v1/organizations/my-org/apis',
          headers: {},
          signal: new AbortController().signal,
        }),
      ).rejects.toBe(dnsError);

      const clock = { now: () => Date.now(), sleep: async () => undefined };
      const layer = new ApigeeHttp({
        baseUrl: 'https://redirect.example',
        transport: fetchTransport,
        tokenProvider: async () => 'tok',
        limiter: new RateLimiter(1000, clock),
        clock,
        random: () => 0,
        requestTimeoutMs: 5_000,
        maxAttempts: 3,
        backoffBaseMs: 1,
        backoffMaxMs: 1,
      });
      spy.mockClear();
      const error: any = await layer
        .getJson(apigeeRequest.environmentsList('my-org'))
        .catch((e): any => e);
      expect(error).toBeInstanceOf(ApigeeRequestError);
      expect(error.attempts).toBe(3);
      expect(spy).toHaveBeenCalledTimes(3);
    } finally {
      spy.mockRestore();
    }
  });

  describe('an answer whose body cannot be read (the connection dropped after the headers)', () => {
    const unreadable = (status: number) =>
      jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        status,
        text: () => Promise.reject(new TypeError('terminated')),
      } as unknown as Response);
    const call = (signal = new AbortController().signal) =>
      fetchTransport({
        method: 'GET',
        url: 'https://apigee.example.com/v1/organizations/my-org/apis',
        headers: {},
        signal,
      });
    afterEach(() => jest.restoreAllMocks());

    it.each([401, 403, 404, 429, 503])(
      'keeps the status %s, with an empty body',
      async status => {
        unreadable(status);
        await expect(call()).resolves.toEqual({ status, body: '' });
      },
    );

    it('rejects for a 2xx answer: its body is the answer, another attempt is right', async () => {
      unreadable(200);
      await expect(call()).rejects.toThrow('terminated');
    });

    it('rejects when the caller aborted, whatever the status', async () => {
      unreadable(403);
      const controller = new AbortController();
      controller.abort(new Error('caller left'));
      await expect(call(controller.signal)).rejects.toThrow('terminated');
    });

    it('through the HTTP layer, a 403 stays an authorisation error and a 503 is retried as a 503', async () => {
      const clock = { now: () => Date.now(), sleep: async () => undefined };
      const layer = () =>
        new ApigeeHttp({
          baseUrl: 'https://apigee.example.com',
          transport: fetchTransport,
          tokenProvider: async () => 'tok',
          limiter: new RateLimiter(1000, clock),
          clock,
          random: () => 0,
          requestTimeoutMs: 5_000,
          maxAttempts: 3,
          backoffBaseMs: 1,
          backoffMaxMs: 1,
        });
      const spy = unreadable(403);
      await expect(
        layer().getJson(apigeeRequest.environmentsList('my-org')),
      ).rejects.toBeInstanceOf(ApigeeAuthError);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockResolvedValue({
        status: 503,
        text: () => Promise.reject(new TypeError('terminated')),
      } as unknown as Response);
      spy.mockClear();
      const error: any = await layer()
        .getJson(apigeeRequest.environmentsList('my-org'))
        .catch((e): any => e);
      expect(error).toBeInstanceOf(ApigeeRequestError);
      expect(error).toMatchObject({ status: 503, attempts: 3 });
      expect(spy).toHaveBeenCalledTimes(3);
    });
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
