// Import boundary (ADR 0001): `-common` is isomorphic. It imports no Backstage backend or frontend package and none
// of the three other packages of this plugin. Package names follow ADR 0001 (a rename for DEC-1 must update the
// patterns below).
const boundary = require('../../scripts/eslint-import-boundary.cjs');

module.exports = boundary(__dirname, [
  'backstage-plugin-apigee-explorer',
  'backstage-plugin-apigee-explorer/**',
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
  '@backstage/core-*',
  '@backstage/core-*/**',
  '@backstage/frontend-*',
  '@backstage/frontend-*/**',
  '@backstage/plugin-*-react',
  '@backstage/plugin-*-react/**',
  'express',
  'express/**',
]);
