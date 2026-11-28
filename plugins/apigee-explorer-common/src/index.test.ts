import { APIGEE_EXPLORER_PLUGIN_ID } from './index';

describe('apigee-explorer-common', () => {
  it('exports the plugin id', () => {
    expect(APIGEE_EXPLORER_PLUGIN_ID).toBe('apigee-explorer');
  });
});
