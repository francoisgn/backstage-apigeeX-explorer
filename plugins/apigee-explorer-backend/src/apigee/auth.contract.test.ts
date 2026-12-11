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
    // Restored in place: other code may hold the `process.env` object.
    for (const key of Object.keys(process.env)) {
      if (!(key in saved)) delete process.env[key];
    }
    Object.assign(process.env, saved);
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
      // The error keeps the class of the failure: `Error` is the library's "no default credentials", while a
      // `TypeError` would mean the constructor or the method no longer exists.
      await expect(provider()).rejects.toThrow(/\(Error\)$/);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
