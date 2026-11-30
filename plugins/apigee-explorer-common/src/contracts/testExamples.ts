import fs from 'node:fs';
import path from 'node:path';

/** Root of the repository, from `plugins/apigee-explorer-common/src/contracts`. */
export const REPO_ROOT = path.resolve(__dirname, '../../../..');
export const SCHEMAS_DIR = path.join(REPO_ROOT, 'schemas');
export const EXAMPLES_DIR = path.join(SCHEMAS_DIR, 'examples');

/** Test helper: the text of a committed example. */
export function exampleText(...segments: string[]): string {
  return fs.readFileSync(path.join(EXAMPLES_DIR, ...segments), 'utf8');
}

/** Test helper: a committed example, parsed, as a fresh mutable object. */
export function example(...segments: string[]): any {
  return JSON.parse(exampleText(...segments));
}

/** Test helper: the file names of an examples folder, sorted. */
export function exampleNames(...segments: string[]): string[] {
  return fs.readdirSync(path.join(EXAMPLES_DIR, ...segments)).sort();
}
