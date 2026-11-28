// Import boundary (ADR 0001): the catalog module never imports the frontend, nor the backend plugin (it reads the
// inventory from the backend plugin over HTTP, ADR 0001 option 4), nor browser-side Backstage packages. Package names
// follow ADR 0001 (a rename for DEC-1 must update the patterns below).
const boundary = require('../../scripts/eslint-import-boundary.cjs');

module.exports = boundary(__dirname, [
  'backstage-plugin-apigee-explorer',
  'backstage-plugin-apigee-explorer/**',
  'backstage-plugin-apigee-explorer-backend',
  'backstage-plugin-apigee-explorer-backend/**',
  '@backstage/core-*',
  '@backstage/core-*/**',
  '@backstage/frontend-*',
  '@backstage/frontend-*/**',
  '@backstage/plugin-*-react',
  '@backstage/plugin-*-react/**',
]);
