import { z } from 'zod';
import {
  SCHEMA_VERSION,
  SCHEMA_VERSION_PATTERN,
  SUPPORTED_SCHEMA_MAJOR,
} from './version';

// Building blocks shared by the two documents. Only JSON-representable Zod types are used (ADR 0002 section 1): the
// JSON Schema is generated from these, so every pattern is a regular expression without flags.

// A Backstage entity name segment: 1 to 63 characters, alphanumerics separated by "-", "_" or "." (ADR 0005, from
// https://backstage.io/docs/features/software-catalog/descriptor-format). Alternation-free, so it is linear.
const SEGMENT = '[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*';

/** Pattern of an entity name: the `id` of a Space becomes the `metadata.name` of its `System` (ADR 0005). */
export const ENTITY_NAME_PATTERN = new RegExp(`^(?=[^/]{1,63}$)${SEGMENT}$`);

/**
 * Pattern of an entity reference, `[<kind>:][<namespace>/]<name>`, with the name and the namespace of at most 63
 * characters (https://backstage.io/docs/features/software-catalog/references/). A bare name is accepted: the
 * provider completes it with the kind of the field and the namespace `default` (ADR 0005 section 3).
 */
export const ENTITY_REF_PATTERN = new RegExp(
  `^(?:[A-Za-z][A-Za-z0-9]*:)?(?:(?=[^/]{1,63}/)${SEGMENT}/)?(?=[^/]{1,63}$)${SEGMENT}$`,
);

/** Pattern of a link to the IaC declaration: http or https only, since the UI renders it as a link. */
export const HTTP_URL_PATTERN = /^https?:\/\/\S+$/;

/** The `schemaVersion` property, shared by both documents. */
export const schemaVersionField = z
  .string()
  .regex(SCHEMA_VERSION_PATTERN, {
    error: `must be a "${SUPPORTED_SCHEMA_MAJOR}.<minor>" version such as "${SCHEMA_VERSION}"`,
  })
  .meta({
    description: `Version of this document format, "<major>.<minor>", starting at "${SCHEMA_VERSION}". Minor: additive changes only. Major: anything a valid older document could fail on. This schema accepts major ${SUPPORTED_SCHEMA_MAJOR}.`,
  });

/** A non-empty string with its description (the JSON Schema `description` is mandatory on every property). */
export function text(description: string) {
  return z
    .string()
    .min(1, { error: 'must not be empty' })
    .meta({ description });
}

/** An entity reference with its description. */
export function entityRef(description: string) {
  return z
    .string()
    .regex(ENTITY_REF_PATTERN, {
      error:
        'must be an entity reference "[<kind>:][<namespace>/]<name>", the name and the namespace of at most 63 characters (letters and digits, separated by "-", "_" or ".")',
    })
    .meta({ description });
}

/** A link to the IaC declaration, http or https. */
export function httpUrl(description: string) {
  return z
    .string()
    .max(2048)
    .regex(HTTP_URL_PATTERN, { error: 'must be an http or https URL' })
    .meta({ description });
}
