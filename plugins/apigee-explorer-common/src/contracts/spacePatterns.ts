/**
 * Syntax of `spaces[].proxyPatterns[]`, fixed by ADR 0005 (amendment of 2026-11-30). The simplest grammar that
 * covers "all proxies of a team by name prefix or suffix":
 *
 * - `*` matches any run of characters, including none; every other character stands for itself;
 * - matching is exact and case-sensitive, on the whole proxy name;
 * - a pattern with no `*` is an exact name;
 * - rejected as ambiguous or pathological: an empty pattern, whitespace or control characters, the characters that
 *   mean something in other glob or regular-expression dialects (`? [ ] { } ( ) ! \ | ^ $ +`), two adjacent
 *   wildcards, a pattern with no literal character (it would claim every proxy), more than
 *   {@link SPACE_PATTERN_MAX_WILDCARDS} wildcards or more than {@link SPACE_PATTERN_MAX_LENGTH} characters.
 *
 * No regular expression is ever built from a pattern: the literal segments between wildcards are looked up in
 * order, leftmost first, which is complete for this grammar (no backtracking, so no ReDoS). With the two bounds
 * above, the work is at most the length of the name times {@link SPACE_PATTERN_MAX_LENGTH}, i.e. linear in the
 * name.
 */

/** Longest accepted pattern, in UTF-16 code units. @public */
export const SPACE_PATTERN_MAX_LENGTH = 128;

/** Most `*` accepted in one pattern. @public */
export const SPACE_PATTERN_MAX_WILDCARDS = 4;

/** A validated pattern, split once so that matching does no parsing. @public */
export interface CompiledSpacePattern {
  /** The pattern as written. */
  readonly source: string;
  /** Literal pieces between the wildcards; a single piece means there was no wildcard (exact name). */
  readonly segments: readonly string[];
}

/** Result of {@link compileSpacePattern}: the compiled pattern, or the kind of the problem (never the value). @public */
export type SpacePatternResult =
  | { ok: true; pattern: CompiledSpacePattern }
  | { ok: false; message: string };

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const WHITESPACE = /\s/u;
const UNSUPPORTED = /[?[\]{}()!\\|^$+]/;

const refuse = (message: string): SpacePatternResult => ({
  ok: false,
  message: `invalid proxy pattern: ${message}`,
});

/**
 * Validates a pattern and prepares it for {@link matchesSpacePattern}. The message names the kind of the problem and
 * never quotes the pattern (it comes from a document and the findings reach logs).
 *
 * @public
 */
export function compileSpacePattern(pattern: string): SpacePatternResult {
  if (pattern.length === 0) return refuse('empty');
  if (pattern.length > SPACE_PATTERN_MAX_LENGTH) {
    return refuse(`too long (at most ${SPACE_PATTERN_MAX_LENGTH} characters)`);
  }
  if (WHITESPACE.test(pattern)) return refuse('whitespace');
  if (CONTROL.test(pattern)) return refuse('control character');
  if (UNSUPPORTED.test(pattern)) {
    return refuse(
      'unsupported character (only `*` is a wildcard; ? [ ] { } ( ) ! \\ | ^ $ + are not allowed)',
    );
  }
  if (pattern.includes('**')) return refuse('adjacent wildcards');
  const segments = pattern.split('*');
  if (segments.length - 1 > SPACE_PATTERN_MAX_WILDCARDS) {
    return refuse(
      `too many wildcards (at most ${SPACE_PATTERN_MAX_WILDCARDS})`,
    );
  }
  if (segments.every(s => s === '')) {
    return refuse('no literal character (it would match every proxy)');
  }
  return { ok: true, pattern: { source: pattern, segments } };
}

/**
 * Whether a proxy name matches a compiled pattern, on the whole name. Linear in the name for a bounded pattern, no
 * backtracking.
 *
 * @public
 */
export function matchesSpacePattern(
  pattern: CompiledSpacePattern,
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
