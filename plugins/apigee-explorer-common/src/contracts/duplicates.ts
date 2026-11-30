import { z } from 'zod';
import { toPointer } from './read';

/**
 * Cross-field rule of ADR 0002 section 7: a key listed twice in one array. One error per later occurrence, at its
 * path, with the path of the first one in `related`. The message cites paths only and never the key: a name comes
 * from the document and has no length bound, and the findings reach logs.
 *
 * Defensive on shapes: a refinement can run on a value that already failed its structural checks.
 */
export function reportDuplicates(
  ctx: z.core.$RefinementCtx,
  items: unknown,
  arrayPath: ReadonlyArray<string | number>,
  field: string,
  what: string,
  normalise: (key: string) => string = key => key,
): void {
  if (!Array.isArray(items)) return;
  const first = new Map<string, number>();
  items.forEach((item, index) => {
    const raw =
      typeof item === 'object' && item !== null
        ? (item as Record<string, unknown>)[field]
        : undefined;
    if (typeof raw !== 'string') return;
    const key = normalise(raw);
    const seen = first.get(key);
    if (seen === undefined) {
      first.set(key, index);
      return;
    }
    const firstPath = toPointer([...arrayPath, seen, field]);
    ctx.addIssue({
      code: 'custom',
      path: [...arrayPath, index, field],
      message: `duplicate ${what}: also used at ${firstPath}`,
      params: { related: [firstPath] },
    });
  });
}
