import { parseSpaces } from './spaces';
import { example } from './testExamples';

// `parseSpaces` rejects a bad pattern at parse time, with the JSON pointer of the pattern (issue #16, ADR 0005).

function withPatterns(patterns: unknown[], second?: unknown[]) {
  const doc = example('valid', 'spaces.full.json') as any;
  doc.spaces[0].proxyPatterns = patterns;
  if (second) doc.spaces[1].proxyPatterns = second;
  return doc;
}

describe('parseSpaces: proxyPatterns syntax', () => {
  it('accepts the patterns of the full example', () => {
    expect(parseSpaces(example('valid', 'spaces.full.json')).ok).toBe(true);
  });

  it('reports each bad pattern at its own path, and no good one', () => {
    const result = parseSpaces(
      withPatterns(['team-a-*', 'a?b', '*'], ['ok-*', 'x**y']),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map(e => e.path).sort()).toEqual([
      '/spaces/0/proxyPatterns/1',
      '/spaces/0/proxyPatterns/2',
      '/spaces/1/proxyPatterns/1',
    ]);
  });

  it('does not quote the pattern in the message', () => {
    const result = parseSpaces(withPatterns(['leaky-secret[']));
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('leaky-secret');
  });
});
