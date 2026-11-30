import {
  compileNamePattern,
  matchesNamePattern,
  NAME_PATTERN_MAX_LENGTH,
  namePatternRegex,
  NAME_PATTERN_MAX_WILDCARDS,
} from './namePattern';

// Syntax of a name pattern, shared by `spaces[].proxyPatterns[]` (ADR 0005 section 7) and the drift exclusions
// (ADR 0004): `*` matches any run of characters, including none; every other character is literal; case-sensitive;
// no regular expression is ever built to match names.

function compiled(pattern: string) {
  const result = compileNamePattern(pattern);
  if (!result.ok)
    throw new Error(`expected a valid pattern: ${result.message}`);
  return result.pattern;
}

describe('compileNamePattern: accepted', () => {
  it.each([
    'orders-api',
    'team-a-*',
    '*-api',
    '*-reports-*',
    'a*b*c',
    'pric*-api',
    'a.b_c-d',
    '*x*',
  ])('accepts %s', pattern => {
    expect(compileNamePattern(pattern).ok).toBe(true);
  });

  it('accepts the longest pattern and the most wildcards allowed', () => {
    expect(compileNamePattern('a'.repeat(NAME_PATTERN_MAX_LENGTH)).ok).toBe(
      true,
    );
    const stars = Array.from(
      { length: NAME_PATTERN_MAX_WILDCARDS },
      () => 'a*',
    ).join('');
    expect(compileNamePattern(stars).ok).toBe(true);
  });
});

describe('compileNamePattern: rejected as ambiguous or pathological', () => {
  const tooManyStars = Array.from(
    { length: NAME_PATTERN_MAX_WILDCARDS + 1 },
    () => 'a*',
  ).join('');

  it.each([
    ['', 'empty'],
    ['*', 'no literal character'],
    ['***', 'adjacent wildcards'],
    ['a**b', 'adjacent wildcards'],
    ['**a', 'adjacent wildcards'],
    ['a?b', 'unsupported character'],
    ['[ab]-api', 'unsupported character'],
    ['{a,b}-api', 'unsupported character'],
    ['(a|b)', 'unsupported character'],
    ['a\\*', 'unsupported character'],
    ['!a', 'unsupported character'],
    ['a+', 'unsupported character'],
    ['^a$', 'unsupported character'],
    ['a b', 'whitespace'],
    [' a', 'whitespace'],
    ['a\t', 'whitespace'],
    ['a\u0000b', 'control character'],
    ['a\u200bb', 'unsupported character'], // zero-width space
    ['a\u00e9b', 'unsupported character'], // not ASCII
    ['caf\u00e9-*', 'unsupported character'],
    ['a'.repeat(NAME_PATTERN_MAX_LENGTH + 1), 'too long'],
    [tooManyStars, 'too many wildcards'],
  ])('rejects %j (%s)', (pattern, reason) => {
    const result = compileNamePattern(pattern);
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining(reason),
    });
  });

  it('never quotes the pattern in its message', () => {
    const result = compileNamePattern('secret-value?');
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('secret-value');
  });
});

describe('matchesNamePattern', () => {
  it.each([
    ['orders-api', 'orders-api', true],
    ['orders-api', 'orders-api2', false],
    ['orders-api', 'Orders-api', false],
    ['team-a-*', 'team-a-orders', true],
    ['team-a-*', 'team-a-', true],
    ['team-a-*', 'team-a', false],
    ['team-a-*', 'xteam-a-orders', false],
    ['*-api', 'orders-api', true],
    ['*-api', '-api', true],
    ['*-api', 'orders-apis', false],
    ['*-reports-*', 'quarterly-reports-api', true],
    ['*-reports-*', 'reports-api', false],
    ['a*b*c', 'abc', true],
    ['a*b*c', 'aXbYc', true],
    ['a*b*c', 'acb', false],
    ['a*b*c', 'abcb', false],
    ['a*b*c', 'abbc', true],
    ['ab*ba', 'aba', false],
    ['ab*ba', 'abba', true],
    ['*aa*', 'a', false],
    ['*aa*', 'baab', true],
    ['a*a', 'a', false],
    ['a*a', 'aa', true],
    ['*ab*ab*', 'abab', true],
    ['*ab*ab*', 'aab', false],
    ['a*bc*c', 'abc', false], // the middle piece must end before the suffix starts
    ['a*bc*c', 'abcc', true],
  ])('%s vs %s is %s', (pattern, name, expected) => {
    expect(matchesNamePattern(compiled(pattern), name)).toBe(expected);
  });

  it('finishes quickly on adversarial input (no backtracking)', () => {
    const long = 'a'.repeat(200_000);
    const pattern = compiled('a*a*a*a*b');
    const started = Date.now();
    expect(matchesNamePattern(pattern, long)).toBe(false);
    expect(matchesNamePattern(pattern, `${long}b`)).toBe(true);
    expect(matchesNamePattern(compiled('*aaaaaaaaab*'), long)).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('compileNamePattern: error codes and allowMatchAll', () => {
  it.each([
    ['', 'empty'],
    ['a'.repeat(NAME_PATTERN_MAX_LENGTH + 1), 'too-long'],
    ['a b', 'whitespace'],
    ['a\u0000', 'control-character'],
    ['a?', 'unsupported-character'],
    ['a**', 'adjacent-wildcards'],
    ['a*a*a*a*a*', 'too-many-wildcards'],
    ['*', 'no-literal'],
  ])('refuses %j with the code %s', (pattern, code) => {
    expect(compileNamePattern(pattern)).toMatchObject({ ok: false, code });
  });

  it('accepts the bare * only when asked, and it then matches every name', () => {
    expect(compileNamePattern('*').ok).toBe(false);
    const result = compileNamePattern('*', { allowMatchAll: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(matchesNamePattern(result.pattern, 'anything')).toBe(true);
    expect(matchesNamePattern(result.pattern, '')).toBe(true);
  });

  it('allowMatchAll lets nothing else through', () => {
    for (const pattern of ['**', '***', 'a**b', 'a?', '', ' ']) {
      expect(compileNamePattern(pattern, { allowMatchAll: true }).ok).toBe(
        false,
      );
    }
  });

  it('the regex of the schema agrees, with and without allowMatchAll', () => {
    for (const pattern of ['*', '**', 'a*', '*a*', 'a?', '']) {
      for (const allowMatchAll of [false, true]) {
        expect(namePatternRegex({ allowMatchAll }).test(pattern)).toBe(
          compileNamePattern(pattern, { allowMatchAll }).ok,
        );
      }
    }
  });
});

describe('namePatternRegex() (the pattern of the JSON Schema)', () => {
  const samples = [
    'orders-api',
    'team-a-*',
    '*-api',
    '*x*',
    'a*b*c*d*e',
    '*a*b*c*d*',
    'a*b*c*d*e*',
    'a*b*c*d*e*f',
    'a'.repeat(128),
    'a'.repeat(129),
    '',
    '*',
    '**',
    'a**b',
    'a?b',
    'a b',
    'a\tb',
    'a\u200bb',
    'caf\u00e9',
    'a\\b',
    '[a]',
    'a/b',
  ];

  it.each(samples)('agrees with compileNamePattern on %j', pattern => {
    const byRegex =
      pattern.length <= NAME_PATTERN_MAX_LENGTH &&
      namePatternRegex().test(pattern);
    expect(byRegex).toBe(compileNamePattern(pattern).ok);
  });

  it('is anchored and has no flag, so every JSON Schema engine reads it the same way', () => {
    expect(namePatternRegex().source.startsWith('^')).toBe(true);
    expect(namePatternRegex().source.endsWith('(?![\\s\\S])')).toBe(true);
    expect(namePatternRegex().flags).toBe('');
  });
});
