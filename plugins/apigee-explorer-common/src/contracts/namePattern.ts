/**
 * Syntax of a name pattern: the `spaces[].proxyPatterns[]` of `spaces.json` (ADR 0005 §7, amendment of 2026-11-30)
 * and, by the same code, the exclusion patterns of the drift engine (ADR 0004, ADR 0007): an adopter learns one
 * syntax. The simplest grammar that covers "all proxies of a team by name prefix or suffix":
 *
 * - `*` matches any run of characters, including none; every other character stands for itself;
 * - matching is exact and case-sensitive, on the whole name;
 * - a pattern with no `*` is an exact name;
 * - visible ASCII only (the plugin's own restriction, not a documented Apigee rule): no whitespace, no control or
 *   Unicode format character such as U+200B, none of the characters that mean something in other glob or
 *   regular-expression dialects (`? [ ] { } ( ) ! \ | ^ $ +`);
 * - rejected as ambiguous or pathological: an empty pattern, two adjacent wildcards, a pattern with no literal
 *   character (a bare `*` matches every name: refused unless the caller passes `allowMatchAll`), more than
 *   {@link NAME_PATTERN_MAX_WILDCARDS} wildcards or more than {@link NAME_PATTERN_MAX_LENGTH} characters.
 *
 * No regular expression is ever built from a pattern to match names: the literal segments between wildcards are
 * looked up in order, leftmost first, which is complete for this grammar (no backtracking, so no ReDoS). With the
 * two bounds above, the work is at most the length of the name times {@link NAME_PATTERN_MAX_LENGTH}, i.e. linear
 * in the name.
 *
 * The whole syntax is also a JSON Schema (`maxLength` and {@link namePatternRegex}), so that an adopter's CI refuses
 * a bad pattern with any validator; the constants below are the single source of the code and of the regex.
 */

/** Longest accepted pattern, in UTF-16 code units. @public */
export const NAME_PATTERN_MAX_LENGTH = 128;

/** Most `*` accepted in one pattern. @public */
export const NAME_PATTERN_MAX_WILDCARDS = 4;

/** Options of {@link compileNamePattern}. @public */
export interface NamePatternOptions {
  /** Accept the bare `*`, which matches every name. Off by default; the caller decides who may use it. */
  allowMatchAll?: boolean;
}

/** A validated pattern, split once so that matching does no parsing. @public */
export interface CompiledNamePattern {
  /** The pattern as written. */
  readonly source: string;
  /** Literal pieces between the wildcards; a single piece means there was no wildcard (exact name). */
  readonly segments: readonly string[];
}

/** Why a pattern is refused. @public */
export type NamePatternErrorCode =
  | 'empty'
  | 'too-long'
  | 'whitespace'
  | 'control-character'
  | 'unsupported-character'
  | 'adjacent-wildcards'
  | 'too-many-wildcards'
  | 'no-literal';

/**
 * Result of {@link compileNamePattern}: the compiled pattern, or the kind of the problem. The message never quotes
 * the pattern (it comes from a document and the findings reach logs).
 *
 * @public
 */
export type NamePatternResult =
  | { ok: true; pattern: CompiledNamePattern }
  | { ok: false; code: NamePatternErrorCode; message: string };

// Visible ASCII (0x21 to 0x7E) minus `? [ ] { } ( ) ! \ | ^ $ +` and minus `*`, which is the wildcard.
const LITERAL = '["#%&\',./0-9:;<=>@A-Z_`a-z~-]';

/**
 * The syntax as one regular expression, for the JSON Schema `pattern` of a name pattern (together with `maxLength`
 * {@link NAME_PATTERN_MAX_LENGTH}). Written in the subset that JSON Schema validators in JavaScript and Python
 * read the same way: no flag, one negative lookahead that bounds the wildcards, and an end-of-input assertion that
 * does not accept a trailing newline. It is never used to match names.
 *
 * @public
 */
export function namePatternRegex(options: NamePatternOptions = {}): RegExp {
  const body = `\\*?${LITERAL}+(?:\\*${LITERAL}+)*\\*?`;
  return new RegExp(
    `^(?![^*]*(?:\\*[^*]*){${NAME_PATTERN_MAX_WILDCARDS}}\\*)${
      options.allowMatchAll ? `(?:\\*|${body})` : body
    }(?![\\s\\S])`,
  );
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const WHITESPACE = /\s/u;
const ALLOWED = new RegExp(`^(?:${LITERAL}|\\*)*$`);

const refuse = (
  code: NamePatternErrorCode,
  message: string,
): NamePatternResult => ({
  ok: false,
  code,
  message: `invalid name pattern: ${message}`,
});

/**
 * Validates a pattern and prepares it for {@link matchesNamePattern}.
 *
 * @public
 */
export function compileNamePattern(
  pattern: string,
  options: NamePatternOptions = {},
): NamePatternResult {
  if (pattern.length === 0) return refuse('empty', 'empty');
  if (pattern.length > NAME_PATTERN_MAX_LENGTH) {
    return refuse(
      'too-long',
      `too long (at most ${NAME_PATTERN_MAX_LENGTH} characters)`,
    );
  }
  if (WHITESPACE.test(pattern)) return refuse('whitespace', 'whitespace');
  if (CONTROL.test(pattern)) {
    return refuse('control-character', 'control character');
  }
  if (!ALLOWED.test(pattern)) {
    return refuse(
      'unsupported-character',
      'unsupported character (visible ASCII only, `*` is the only wildcard; ? [ ] { } ( ) ! \\ | ^ $ + are not allowed)',
    );
  }
  if (pattern.includes('**')) {
    return refuse('adjacent-wildcards', 'adjacent wildcards');
  }
  const segments = pattern.split('*');
  if (segments.length - 1 > NAME_PATTERN_MAX_WILDCARDS) {
    return refuse(
      'too-many-wildcards',
      `too many wildcards (at most ${NAME_PATTERN_MAX_WILDCARDS})`,
    );
  }
  if (segments.every(s => s === '') && !options.allowMatchAll) {
    return refuse(
      'no-literal',
      'no literal character (it would match every name)',
    );
  }
  return { ok: true, pattern: { source: pattern, segments } };
}

/**
 * Whether a name matches a compiled pattern, on the whole name. Linear in the name for a bounded pattern, no
 * backtracking.
 *
 * @public
 */
export function matchesNamePattern(
  pattern: CompiledNamePattern,
  name: string,
): boolean {
  const { segments } = pattern;
  if (segments.length === 1) return name === segments[0];
  const first = segments[0];
  const last = segments[segments.length - 1];
  if (name.length < first.length + last.length) return false;
  if (!name.startsWith(first) || !name.endsWith(last)) return false;
  // Middle segments, leftmost match each, inside the part left between the prefix and the suffix.
  const end = name.length - last.length;
  const body = name.slice(0, end);
  let position = first.length;
  for (let i = 1; i < segments.length - 1; i++) {
    const found = body.indexOf(segments[i], position);
    if (found < 0) return false;
    position = found + segments[i].length;
  }
  return true;
}
