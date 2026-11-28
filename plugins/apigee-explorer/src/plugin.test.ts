import { apigeeExplorerPlugin } from './plugin';
import defaultExport from './index';

describe('apigee-explorer frontend plugin', () => {
  it('is the default export, with the plugin id apigee-explorer', () => {
    expect(defaultExport).toBe(apigeeExplorerPlugin);
    expect(apigeeExplorerPlugin.pluginId).toBe('apigee-explorer');
  });
});
