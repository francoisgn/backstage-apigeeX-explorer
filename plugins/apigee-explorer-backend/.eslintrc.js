// Import boundary (ADR 0001): the backend never imports the frontend or browser-side Backstage packages; it shares
// types and constants through the `-common` package. Package names follow ADR 0001 (a rename for DEC-1 must update
// the patterns below).
module.exports = require('@backstage/cli/config/eslint-factory')(__dirname, {
  restrictedImportPatterns: [
    'backstage-plugin-apigee-explorer',
    'backstage-plugin-apigee-explorer/**',
    '@backstage/core-*',
    '@backstage/core-*/**',
    '@backstage/frontend-*',
    '@backstage/frontend-*/**',
    '@backstage/plugin-*-react',
    '@backstage/plugin-*-react/**',
  ],
});
