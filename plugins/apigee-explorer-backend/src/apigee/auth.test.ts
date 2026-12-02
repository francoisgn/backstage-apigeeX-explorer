import { GoogleAuth } from 'google-auth-library';
import {
  APIGEE_OAUTH_SCOPE,
  AccessTokenSource,
  createAdcTokenProvider,
} from './auth';
import { ADC_DOCS_URL, ApigeeCredentialsError } from './errors';

// The real library is replaced: no test reaches the metadata server, a credentials file or Google.
jest.mock('google-auth-library', () => ({ GoogleAuth: jest.fn() }));
const GoogleAuthMock = GoogleAuth as unknown as jest.Mock;

describe('createAdcTokenProvider', () => {
  beforeEach(() => GoogleAuthMock.mockReset());

  it('uses Application Default Credentials with the cloud-platform scope, created on first use', async () => {
    const getAccessToken = jest.fn().mockResolvedValue('tok-1');
    GoogleAuthMock.mockImplementation(() => ({ getAccessToken }));

    const provider = createAdcTokenProvider();
    expect(GoogleAuthMock).not.toHaveBeenCalled();

    await expect(provider()).resolves.toBe('tok-1');
    expect(GoogleAuthMock).toHaveBeenCalledTimes(1);
    expect(GoogleAuthMock).toHaveBeenCalledWith({
      scopes: [APIGEE_OAUTH_SCOPE],
    });
    expect(APIGEE_OAUTH_SCOPE).toBe(
      'https://www.googleapis.com/auth/cloud-platform',
    );

    await provider();
    expect(GoogleAuthMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken).toHaveBeenCalledTimes(2);
  });

  it('shares one token lookup between concurrent callers', async () => {
    let release!: (token: string) => void;
    const source: AccessTokenSource = {
      getAccessToken: jest.fn(
        () => new Promise<string>(resolve => (release = resolve)),
      ),
    };
    const provider = createAdcTokenProvider(source);
    const all = Promise.all([provider(), provider(), provider()]);
    release('shared');
    await expect(all).resolves.toEqual(['shared', 'shared', 'shared']);
    expect(source.getAccessToken).toHaveBeenCalledTimes(1);
  });

  it('turns a failed lookup into one clear error that names the ADC documentation', async () => {
    const source: AccessTokenSource = {
      getAccessToken: jest
        .fn()
        .mockRejectedValue(new Error('Could not load the default credentials')),
    };
    const provider = createAdcTokenProvider(source);
    const error: any = await provider().catch((e): any => e);
    expect(error).toBeInstanceOf(ApigeeCredentialsError);
    expect(error.message).toContain(ADC_DOCS_URL);
    expect(ADC_DOCS_URL).toBe(
      'https://docs.cloud.google.com/docs/authentication/application-default-credentials',
    );
  });

  it('does not copy the message of the library into the error: a malformed credential file may be quoted in it', async () => {
    const fragment = 'LEAKED-PRIVATE-KEY-FRAGMENT';
    const provider = createAdcTokenProvider({
      getAccessToken: async () => {
        throw new SyntaxError(
          `Unexpected token ${fragment} in JSON at position 1`,
        );
      },
    });
    const error: any = await provider().catch((e): any => e);
    expect(error).toBeInstanceOf(ApigeeCredentialsError);
    expect(error.message).toContain(ADC_DOCS_URL);
    expect(
      `${error.message}${error.stack}${JSON.stringify(error)}`,
    ).not.toContain(fragment);
  });

  it.each([null, undefined, ''])(
    'treats the token %p as no credentials',
    async token => {
      const provider = createAdcTokenProvider({
        getAccessToken: async () => token,
      });
      await expect(provider()).rejects.toBeInstanceOf(ApigeeCredentialsError);
    },
  );

  it('asks again after a failure: a later credential is picked up, nothing is cached forever', async () => {
    const getAccessToken = jest
      .fn()
      .mockRejectedValueOnce(new Error('no credentials yet'))
      .mockResolvedValueOnce('tok-later');
    const provider = createAdcTokenProvider({ getAccessToken });
    await expect(provider()).rejects.toBeInstanceOf(ApigeeCredentialsError);
    await expect(provider()).resolves.toBe('tok-later');
  });
});
