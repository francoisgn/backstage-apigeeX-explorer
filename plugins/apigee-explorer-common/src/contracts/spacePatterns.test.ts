import {
  compileSpacePattern,
  matchesSpacePattern,
  SPACE_PATTERN_MAX_LENGTH,
  SPACE_PATTERN_MAX_WILDCARDS,
} from './spacePatterns';

// Syntax of `spaces[].proxyPatterns[]` (ADR 0005, amendment of 2026-11-30): `*` matches any run of characters,
// including none; every other character is literal; case-sensitive; no regular expression is ever built.

function compiled(pattern: string) {
  const result = compileSpacePattern(pattern);
  if (!result.ok)
    throw new Error(`expected a valid pattern: ${result.message}`);
  return result.pattern;
}

describe('compileSpacePattern: accepted', () => {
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
    expect(compileSpacePattern(pattern).ok).toBe(true);
  });

  it('accepts the longest pattern and the most wildcards allowed', () => {
    expect(compileSpacePattern('a'.repeat(SPACE_PATTERN_MAX_LENGTH)).ok).toBe(
      true,
    );
    const stars = Array.from(
      { length: SPACE_PATTERN_MAX_WILDCARDS },
      () => 'a*',
    ).join('');
    expect(compileSpacePattern(stars).ok).toBe(true);
  });
});

describe('compileSpacePattern: rejected as ambiguous or pathological', () => {
  const tooManyStars = Array.from(
    { length: SPACE_PATTERN_MAX_WILDCARDS + 1 },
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
    ['a'.repeat(SPACE_PATTERN_MAX_LENGTH + 1), 'too long'],
    [tooManyStars, 'too many wildcards'],
  ])('rejects %j (%s)', (pattern, reason) => {
    const result = compileSpacePattern(pattern);
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining(reason),
    });
  });

  it('never quotes the pattern in its message', () => {
    const result = compileSpacePattern('secret-value?');
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('secret-value');
  });
});

describe('matchesSpacePattern', () => {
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
    expect(matchesSpacePattern(compiled(pattern), name)).toBe(expected);
  });

  it('finishes quickly on adversarial input (no backtracking)', () => {
    const long = 'a'.repeat(200_000);
    const pattern = compiled('a*a*a*a*b');
    const started = Date.now();
    expect(matchesSpacePattern(pattern, long)).toBe(false);
    expect(matchesSpacePattern(pattern, `${long}b`)).toBe(true);
    expect(matchesSpacePattern(compiled('*aaaaaaaaab*'), long)).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
