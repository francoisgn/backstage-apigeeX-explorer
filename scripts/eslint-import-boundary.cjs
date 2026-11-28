'use strict';
// Import boundary of ADR 0001 for the ESLint config of a package. Takes glob-like package patterns (`*` within a path
// segment, `**` across segments) and returns the Backstage ESLint factory options that forbid them in
//   - static imports and `export ... from` (no-restricted-imports, error message names the import),
//   - dynamic `import('x')` and `require('x')` with a string literal (no-restricted-syntax).
// Limit: a specifier built at run time (a variable, a template with an expression) cannot be seen by a lint rule.

const toRegExpSource = pattern =>
  `^${pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*')}$`;

const syntaxFor = patterns => {
  // An esquery regex literal cannot contain a `/`, not even escaped: write it as \x2f
  const source = patterns.map(toRegExpSource).join('|').replace(/\//g, '\\x2f');
  const message =
    'Import boundary (ADR 0001): this package may not load that module';
  return [
    {
      selector: `ImportExpression[source.value=/${source}/]`,
      message: `${message} (dynamic import).`,
    },
    {
      selector: `CallExpression[callee.name='require'][arguments.0.value=/${source}/]`,
      message: `${message} (require).`,
    },
  ];
};

// The Backstage role configuration of some roles (frontend-plugin) sets its own `no-restricted-syntax`, which would
// replace ours, so the selectors are appended to the final configuration, in the main rules and in every override
// (tests), and the severity is raised to error.
module.exports = (dir, patterns) => {
  const config = require('@backstage/cli/config/eslint-factory')(dir, {
    restrictedImportPatterns: patterns,
  });
  const extra = syntaxFor(patterns);
  const append = rules => {
    if (!rules) return;
    const [, ...current] = [].concat(
      rules['no-restricted-syntax'] ?? ['error'],
    );
    rules['no-restricted-syntax'] = ['error', ...current, ...extra];
  };
  append((config.rules = config.rules ?? {}));
  for (const override of config.overrides ?? []) {
    if (override.rules && override.rules['no-restricted-syntax']) {
      append(override.rules);
    }
  }
  return config;
};
