/**
 * Whether a URL host name (`URL.hostname`) is a loopback one: `localhost`, `[::1]` or `127.x.x.x`. The Apigee base URL
 * may use plain `http` for such a host only (a local stub): the bearer token is sent to it. One test for the
 * configuration (`readApigeeExplorerConfig`) and the client, so they cannot disagree.
 */
export function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '[::1]' ||
    /^127(\.\d{1,3}){3}$/.test(hostname)
  );
}
