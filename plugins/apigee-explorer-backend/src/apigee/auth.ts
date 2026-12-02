import { GoogleAuth } from 'google-auth-library';
import { ApigeeCredentialsError } from './errors';

/** OAuth scope of the Apigee API (ADR 0003 section 2). */
export const APIGEE_OAUTH_SCOPE =
  'https://www.googleapis.com/auth/cloud-platform';

/** Returns a current OAuth access token. Never logged, never stored in an error. */
export type AccessTokenProvider = () => Promise<string>;

/** What the provider needs of the credentials library: the token of the current identity. */
export interface AccessTokenSource {
  getAccessToken(): Promise<string | null | undefined>;
}

/**
 * Token provider over Application Default Credentials (ADR 0003 section 2): `GOOGLE_APPLICATION_CREDENTIALS` (which
 * may point to a Workload Identity Federation configuration), the gcloud ADC file, or the attached service account.
 * There is no credential setting in the plugin. The library is created on first use, so constructing the provider
 * touches nothing; it caches and refreshes the token itself.
 *
 * Any failure becomes one {@link ApigeeCredentialsError} naming the ADC documentation. The failure is not
 * remembered: a credential that appears later is picked up by the next call, and the HTTP layer never retries it.
 *
 * @param source replaces the library, for tests
 */
export function createAdcTokenProvider(
  source?: AccessTokenSource,
): AccessTokenProvider {
  let auth: AccessTokenSource | undefined = source;
  let inFlight: Promise<string> | undefined;

  const lookup = async (): Promise<string> => {
    let token: string | null | undefined;
    try {
      auth ??= new GoogleAuth({ scopes: [APIGEE_OAUTH_SCOPE] });
      token = await auth.getAccessToken();
    } catch (error) {
      // Only the class of the failure: the message of a library that parsed a credential file can quote the file.
      throw new ApigeeCredentialsError(
        error instanceof Error ? error.name : undefined,
      );
    }
    if (!token) throw new ApigeeCredentialsError('the identity gave no token');
    return token;
  };

  return () => {
    // Concurrent callers (the collector runs several requests at once) share one lookup.
    inFlight ??= lookup().finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  };
}
