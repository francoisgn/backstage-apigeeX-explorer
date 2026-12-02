/** The only shape of request the client can send: a `GET` (the type has no other verb, ADR 0003 section 1). */
export interface ApigeeTransportRequest {
  readonly method: 'GET';
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
}

/** The answer of a transport: the status and the whole body as text. */
export interface ApigeeTransportResponse {
  readonly status: number;
  readonly body: string;
}

/** A request the transport refused on purpose (a redirect): retrying it cannot change the outcome. */
export class TransportRefusedError extends Error {}

/**
 * Sends one request. Injected, so that tests run on recorded fixtures with no network. It rejects on a network error
 * or when the signal aborts, or when the body of a 2xx answer cannot be read; it never rejects on an HTTP status.
 */
export type ApigeeTransport = (
  request: ApigeeTransportRequest,
) => Promise<ApigeeTransportResponse>;

/**
 * Default transport over the global `fetch` (Node 18 and later; no HTTP library is added). A redirect is an error,
 * never followed: the request carries a bearer token, which must not go to a host the configuration did not name.
 * The whole body is buffered in memory and parsed at once: no answer is streamed, and no size bound is applied
 * (the largest, `apis.list`, grows with the number of proxies; its size was not measured, ADR 0003).
 */
export const fetchTransport: ApigeeTransport = async request => {
  let response: Response;
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: { ...request.headers },
      signal: request.signal,
      redirect: 'error',
    });
  } catch (error) {
    // With `redirect: 'error'`, `fetch` rejects with a `TypeError: fetch failed` whose cause is an `Error` with exactly
    // the message "unexpected redirect" (read on Node 24.22.3, undici). Another attempt would be redirected again, so
    // it is told apart from a network error; any other cause, a DNS error for a host named "redirect..." included,
    // stays retryable.
    const cause = (error as { cause?: { message?: unknown } } | null)?.cause;
    if (cause?.message === 'unexpected redirect') {
      throw new TransportRefusedError('a redirect was refused');
    }
    throw error;
  }
  let body: string;
  try {
    body = await response.text();
  } catch (error) {
    // The status already says what the answer is: a 401, a 403, a 404 or a 5xx whose body is lost keeps its status,
    // so the caller still maps and retries it as such. A 2xx answer needs its body (another attempt is right), and
    // a caller that aborted is not interested in an answer.
    if (request.signal.aborted || response.status < 300) throw error;
    body = '';
  }
  return { status: response.status, body };
};
