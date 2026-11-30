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

/**
 * Sends one request. Injected, so that tests run on recorded fixtures with no network. It rejects on a network error
 * or when the signal aborts; it never rejects on an HTTP status.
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
  const response = await fetch(request.url, {
    method: request.method,
    headers: { ...request.headers },
    signal: request.signal,
    redirect: 'error',
  });
  return { status: response.status, body: await response.text() };
};
