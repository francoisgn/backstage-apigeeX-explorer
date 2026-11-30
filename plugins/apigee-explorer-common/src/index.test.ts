import {
  APIGEE_EXPLORER_PLUGIN_ID,
  generateContractSchemas,
  parseDesiredState,
  parseSpaces,
} from './index';

describe('apigee-explorer-common', () => {
  it('exports the plugin id', () => {
    expect(APIGEE_EXPLORER_PLUGIN_ID).toBe('apigee-explorer');
  });

  it('exports the contracts from the package entry', () => {
    expect(typeof parseSpaces).toBe('function');
    expect(typeof parseDesiredState).toBe('function');
    expect(Object.keys(generateContractSchemas())).toHaveLength(2);
  });
});
