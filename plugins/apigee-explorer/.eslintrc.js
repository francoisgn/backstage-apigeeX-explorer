// Import boundary (ADR 0001): the frontend never imports the backend, the catalog module or any Node-side Backstage
// package; it shares types and constants through the `-common` package. Package names follow ADR 0001 (a rename for
// DEC-1 must update the patterns below).
module.exports = require('@backstage/cli/config/eslint-factory')(__dirname, {
  restrictedImportPatterns: [
    'backstage-plugin-apigee-explorer-backend',
    'backstage-plugin-apigee-explorer-backend/**',
    'backstage-plugin-catalog-backend-module-apigee-explorer',
    'backstage-plugin-catalog-backend-module-apigee-explorer/**',
    '@backstage/backend-*',
    '@backstage/backend-*/**',
    '@backstage/plugin-*-backend',
    '@backstage/plugin-*-backend/**',
    '@backstage/plugin-*-node',
    '@backstage/plugin-*-node/**',
  ],
});
