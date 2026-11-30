import { resolvePackagePath } from '@backstage/backend-plugin-api';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApigeeTransport,
  ApigeeTransportRequest,
  ApigeeTransportResponse,
} from './transport';

// Test helpers: the recorded fixtures of `fixtures/apigee/` (LOT-005) served through an injected transport. No socket
// is opened: the transport answers from the files named by `dataset.json`, by method, path and query.

// `fixtures/` sits at the root of the repository, two levels above this package.
export const FIXTURES_DIR = resolvePackagePath(
  'backstage-plugin-apigee-explorer-backend',
  '../../fixtures/apigee',
);
/** A placeholder host: a request that does not go to it did not use the configured base URL. */
export const STUB_BASE_URL = 'https://apigee.stub.example';
export const TOKEN = 'test-token-0123456789';

type Json = any; // fixture files are arbitrary JSON, checked by the schemas of the model

export const dataset: Json = JSON.parse(
  fs.readFileSync(path.join(FIXTURES_DIR, 'dataset.json'), 'utf8'),
);
export const expectedSnapshot: Json = JSON.parse(
  fs.readFileSync(path.join(FIXTURES_DIR, 'expected/snapshot.json'), 'utf8'),
);

export const readFixture = (rel: string): string =>
  fs.readFileSync(path.join(FIXTURES_DIR, rel), 'utf8');

/** `path?a=1&b=2` with the query sorted: the identity of a recorded request. */
export function requestKey(
  pathname: string,
  query: Record<string, string> = {},
): string {
  const q = Object.keys(query)
    .sort()
    .map(k => `${k}=${query[k]}`)
    .join('&');
  return q ? `${pathname}?${q}` : pathname;
}

export function keyOfUrl(url: string): string {
  const u = new URL(url);
  const query: Record<string, string> = {};
  u.searchParams.forEach((v, k) => {
    query[k] = v;
  });
  return requestKey(u.pathname, query);
}

export const json = (
  status: number,
  body: unknown,
): ApigeeTransportResponse => ({
  status,
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

export interface FixtureTransport {
  transport: ApigeeTransport;
  /** Every request received, in order. */
  requests: ApigeeTransportRequest[];
  /** Keys of the requests that no fixture records (answered 404). */
  unknown: string[];
}

/**
 * Serves the dataset. `variant` selects the files of a variant (they replace the main file of the same request);
 * `respond` may answer first (return `undefined` to fall through to the fixtures).
 */
export function fixtureTransport(
  options: {
    variant?: string;
    respond?: (
      request: ApigeeTransportRequest,
      key: string,
    ) => ApigeeTransportResponse | undefined;
  } = {},
): FixtureTransport {
  const files = new Map<string, string>();
  for (const f of dataset.files) {
    if (f.variant && f.variant !== options.variant) continue;
    files.set(requestKey(f.request.path, f.request.query), f.path);
  }
  const requests: ApigeeTransportRequest[] = [];
  const unknown: string[] = [];
  const transport: ApigeeTransport = async request => {
    requests.push(request);
    const key = keyOfUrl(request.url);
    const answered = options.respond?.(request, key);
    if (answered) return answered;
    const file = files.get(key);
    if (file === undefined) {
      unknown.push(key);
      return json(404, {
        error: { code: 404, message: 'not found', status: 'NOT_FOUND' },
      });
    }
    return { status: 200, body: readFixture(file) };
  };
  return { transport, requests, unknown };
}

/** Requests the fixtures record, other than Analytics (LOT-021), as keys. */
export function recordedInventoryKeys(): string[] {
  return dataset.files
    .filter((f: Json) => !f.variant && f.kind !== 'stats.get')
    .map((f: Json) => requestKey(f.request.path, f.request.query));
}
