// Import boundary (ADR 0001): the frontend never imports the backend, the catalog module or any Node-side Backstage
// package; it shares types and constants through the `-common` package. Package names follow ADR 0001 (a rename for
// DEC-1 must update the patterns below).
const boundary = require('../../scripts/eslint-import-boundary.cjs');

module.exports = boundary(__dirname, [
  'backstage-plugin-apigee-explorer-backend',
  'backstage-plugin-apigee-explorer-backend/**',
  'backstage-plugin-catalog-backend-module-apigee-explorer',
  'backstage-plugin-catalog-backend-module-apigee-explorer/**',
  '@backstage/backend-*',
  '@backstage/backend-*/**',
  '@backstage/plugin-*-backend',
  '@backstage/plugin-*-backend/**',
  '@backstage/plugin-*-backend-module-*',
  '@backstage/plugin-*-backend-module-*/**',
  '@backstage/plugin-*-node',
  '@backstage/plugin-*-node/**',
]);
