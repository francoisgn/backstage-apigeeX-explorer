import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createAdcTokenProvider } from './auth';
import { ApigeeCredentialsError } from './errors';

// Contract test with the real google-auth-library (auth.test.ts replaces it): `new GoogleAuth({ scopes })` and
// `getAccessToken()` still exist and, with no ADC source, fail into the one clear error. Nothing leaves the machine.
describe('createAdcTokenProvider with the real google-auth-library and no ADC source', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('fails into ApigeeCredentialsError', async () => {
    const home = mkdtempSync(join(tmpdir(), 'adc-empty-'));
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.GOOGLE_CLOUD_QUOTA_PROJECT;
    process.env.HOME = home;
    process.env.APPDATA = home;
    process.env.CLOUDSDK_CONFIG = home;
    // The metadata-server probe must fail fast and never leave the machine.
    process.env.METADATA_SERVER_DETECTION = 'none';
    try {
      const provider = createAdcTokenProvider();
      await expect(provider()).rejects.toBeInstanceOf(ApigeeCredentialsError);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
