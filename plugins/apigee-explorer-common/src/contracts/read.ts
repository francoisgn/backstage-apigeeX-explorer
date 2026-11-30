import { z } from 'zod';
import {
  ANY_SCHEMA_VERSION,
  MAX_DOCUMENT_BYTES,
  SUPPORTED_SCHEMA_MAJOR,
  SUPPORTED_SCHEMA_MINOR,
} from './version';

/**
 * One finding of a reader: where, and what. Messages name the kind of a bad value, never the value (a document may
 * hold anything, and the findings reach logs).
 *
 * @public
 */
export interface ContractIssue {
  /** JSON pointer (RFC 6901) of the offending value in the document; `''` is the document itself. */
  path: string;
  message: string;
  /** Pointers of the other occurrences, for a rule that spans several values (a duplicate id). */
  related?: string[];
}

/**
 * Result of reading a contract document: typed data and warnings, or a list of located errors, never both.
 *
 * @public
 */
export type ContractParseResult<T> =
  | { ok: true; data: T; warnings: ContractIssue[] }
  | { ok: false; errors: ContractIssue[] };

/**
 * Options of the readers.
 *
 * @public
 */
export interface ContractReadOptions {
  /** Bound on a document given as text, in UTF-8 bytes. Defaults to {@link MAX_DOCUMENT_BYTES}. */
  maxBytes?: number;
}

/** JSON pointer of a path, with the `~` and `/` escapes of RFC 6901. */
export function toPointer(path: ReadonlyArray<PropertyKey>): string {
  return path
    .map(p => `/${String(p).replace(/~/g, '~0').replace(/\//g, '~1')}`)
    .join('');
}

const SUPPORTED_TEXT = `supported versions: ${SUPPORTED_SCHEMA_MAJOR}.0 to ${SUPPORTED_SCHEMA_MAJOR}.x (this reader implements ${SUPPORTED_SCHEMA_MAJOR}.${SUPPORTED_SCHEMA_MINOR}; a later minor is read with its unknown properties ignored)`;

/** Length of a string once encoded in UTF-8, without encoding it (a document may be large). */
function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      i + 1 < text.length &&
      text.charCodeAt(i + 1) >= 0xdc00 &&
      text.charCodeAt(i + 1) <= 0xdfff
    ) {
      bytes += 4; // a surrogate pair is one 4-byte character
      i += 1;
    } else bytes += 3; // including an unpaired surrogate, which encodes as U+FFFD (3 bytes)
  }
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail<T>(path: string, message: string): ContractParseResult<T> {
  return { ok: false, errors: [{ path, message }] };
}

/** "at line L column C" from the engine's message, without the content it may quote. */
function jsonErrorPlace(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const place = /line (\d+) column (\d+)/.exec(message);
  return place ? ` (at line ${place[1]}, column ${place[2]})` : '';
}

/** Plain readable message of a Zod issue; a missing property says so. */
function messageOf(issue: z.core.$ZodIssue): string {
  if (
    issue.code === 'invalid_type' &&
    /received undefined$/.test(issue.message)
  ) {
    return 'is required';
  }
  return issue.message;
}

/** Where a tolerable unknown enum value sits and what to set aside: the path of the node to remove, if any. */
export type TolerableValue = (
  path: ReadonlyArray<PropertyKey>,
) => ReadonlyArray<PropertyKey> | undefined;

function nodeAt(tree: unknown, path: ReadonlyArray<PropertyKey>): unknown {
  let node: unknown = tree;
  for (const step of path) {
    node =
      isRecord(node) || Array.isArray(node) ? (node as any)[step] : undefined;
  }
  return node;
}

/** Deletes, from a plain JSON tree, the properties named by `unrecognized_keys` issues. */
function removeKeys(tree: unknown, issues: z.core.$ZodIssue[]) {
  for (const issue of issues) {
    if (issue.code !== 'unrecognized_keys') continue;
    const node = nodeAt(tree, issue.path);
    if (isRecord(node)) for (const key of issue.keys) delete node[key];
  }
}

/** For each array that lost items: its path (in the submitted document) and the original index of each kept item. */
type KeptIndices = Map<string, ReadonlyArray<number>>;

/**
 * Removes array items by path, each affected array compacted once, in order (linear, not one splice per item).
 * Returns, per array, the original index of the items that stay, to put error paths back in the submitted document.
 */
function removeItems(
  tree: unknown,
  paths: ReadonlyArray<ReadonlyArray<PropertyKey>>,
): KeptIndices {
  const byParent = new Map<
    string,
    { parent: ReadonlyArray<PropertyKey>; drop: Set<number> }
  >();
  for (const path of paths) {
    const parent = path.slice(0, -1);
    const key = toPointer(parent);
    const entry = byParent.get(key) ?? { parent, drop: new Set<number>() };
    entry.drop.add(Number(path[path.length - 1]));
    byParent.set(key, entry);
  }
  const kept: KeptIndices = new Map();
  for (const [key, { parent, drop }] of byParent) {
    const array = nodeAt(tree, parent);
    if (!Array.isArray(array)) continue;
    const keep: number[] = [];
    for (let i = 0; i < array.length; i++) {
      if (drop.has(i)) continue;
      array[keep.length] = array[i];
      keep.push(i);
    }
    array.length = keep.length;
    kept.set(key, keep);
  }
  return kept;
}

/** Puts a path of the cleaned tree back in the coordinates of the submitted document. */
function originalPath(
  path: ReadonlyArray<PropertyKey>,
  kept: KeptIndices,
): PropertyKey[] {
  const out: PropertyKey[] = [];
  for (const step of path) {
    const keep = kept.get(toPointer(out));
    out.push(keep && typeof step === 'number' ? keep[step] ?? step : step);
  }
  return out;
}

/** The same for a JSON pointer (the `related` paths of a cross-field issue). */
function originalPointer(pointer: string, kept: KeptIndices): string {
  const steps = pointer
    .split('/')
    .slice(1)
    .map(p => p.replace(/~1/g, '/').replace(/~0/g, '~'))
    .map(p => (/^(0|[1-9][0-9]*)$/.test(p) ? Number(p) : p));
  return toPointer(originalPath(steps, kept));
}

/**
 * Reads one contract document: size bound, JSON, `schemaVersion`, then the Zod schema (ADR 0002). Strict for what
 * the document says (an unknown property is an error), tolerant for a newer minor of the same major: its unknown
 * properties, and the unknown values of the enums `tolerable` names, are set aside, each reported as a warning. Pure: no I/O, no clock, no logging.
 *
 * @internal
 */
export function readContractDocument<T>(
  schema: z.ZodType<T>,
  input: unknown,
  options: ContractReadOptions = {},
  tolerable?: TolerableValue,
): ContractParseResult<T> {
  let value: unknown = input;
  if (typeof input === 'string') {
    const maxBytes = options.maxBytes ?? MAX_DOCUMENT_BYTES;
    // UTF-16 units are never more than bytes: a text longer than the bound in units is already over it.
    if (input.length > maxBytes || utf8Length(input) > maxBytes) {
      return fail(
        '',
        `document is larger than the ${maxBytes} byte limit; nothing was read`,
      );
    }
    try {
      value = JSON.parse(input);
    } catch (error) {
      return fail('', `document is not valid JSON${jsonErrorPlace(error)}`);
    }
  }
  if (!isRecord(value)) return fail('', 'document must be a JSON object');

  const version = value.schemaVersion;
  const parts =
    typeof version === 'string' ? ANY_SCHEMA_VERSION.exec(version) : null;
  if (!parts) {
    return fail(
      '/schemaVersion',
      `schemaVersion is required and must be "<major>.<minor>" (${SUPPORTED_TEXT})`,
    );
  }
  if (Number(parts[1]) !== SUPPORTED_SCHEMA_MAJOR) {
    return fail(
      '/schemaVersion',
      `unsupported schemaVersion "${version}" (${SUPPORTED_TEXT}); nothing was loaded`,
    );
  }
  const newerMinor = Number(parts[2]) > SUPPORTED_SCHEMA_MINOR;

  const first = schema.safeParse(value);
  if (first.success) return { ok: true, data: first.data, warnings: [] };

  const unknown = first.error.issues.filter(
    i => i.code === 'unrecognized_keys',
  );
  // An unknown value of a closed enum, where the contract says a newer minor may add values (ADR 0002 section 6).
  const unknownValues = first.error.issues.flatMap(issue => {
    const target =
      issue.code === 'invalid_value' &&
      typeof nodeAt(value, issue.path) === 'string' // a number or an object is a wrong type, not a new value
        ? tolerable?.(issue.path)
        : undefined;
    return target ? [{ issue, target }] : [];
  });
  if (!newerMinor || (unknown.length === 0 && unknownValues.length === 0)) {
    return { ok: false, errors: first.error.issues.flatMap(describeIssue) };
  }

  // Newer minor: set aside what this release does not know, read the rest. What remains wrong is reported from the
  // second read, which is the truth about the document without them.
  const note = `schemaVersion ${version} is newer than the ${SUPPORTED_SCHEMA_MAJOR}.${SUPPORTED_SCHEMA_MINOR} this release supports`;
  const warnings: ContractIssue[] = [
    ...unknown.flatMap(issue =>
      describeIssue(issue).map(w => ({
        path: w.path,
        message: `unknown property ignored: ${note}`,
      })),
    ),
    ...unknownValues.map(({ issue }) => ({
      path: toPointer(issue.path),
      message: `unknown value ignored: ${note}`,
    })),
  ];
  // A JSON round trip, not `structuredClone` (absent from some browser-like test environments): the document is JSON.
  const tree = JSON.parse(JSON.stringify(value));
  removeKeys(tree, unknown);
  const kept = removeItems(
    tree,
    unknownValues.map(u => u.target),
  );
  const second = schema.safeParse(tree);
  if (!second.success) {
    // Errors point into the document as submitted, not into the one cleaned of what this release does not know.
    const errors = second.error.issues.flatMap(issue =>
      describeIssue(issue).map(e => ({
        ...e,
        path: originalPointer(e.path, kept),
        ...(e.related
          ? { related: e.related.map(r => originalPointer(r, kept)) }
          : {}),
      })),
    );
    for (const e of errors) {
      if (e.related) {
        e.message = e.message.replace(
          /also used at \S+/,
          `also used at ${e.related[0]}`,
        );
      }
    }
    return { ok: false, errors };
  }
  return { ok: true, data: second.data, warnings };
}

function describeIssue(issue: z.core.$ZodIssue): ContractIssue[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map(key => ({
      path: toPointer([...issue.path, key]),
      message:
        'unknown property: the schema rejects properties it does not define',
    }));
  }
  const related = (issue as { params?: { related?: string[] } }).params
    ?.related;
  return [
    {
      path: toPointer(issue.path),
      message: messageOf(issue),
      ...(related ? { related } : {}),
    },
  ];
}
