import { z } from 'zod';
import {
  entityRef,
  ENTITY_NAME_PATTERN,
  schemaVersionField,
  text,
} from './fields';
import {
  ContractParseResult,
  ContractReadOptions,
  readContractDocument,
  toPointer,
} from './read';

const spaceProxySchema = z.strictObject({
  name: text(
    'Name of the API proxy, as in Apigee. The same name can be listed in several Spaces: the resolver reports that as a conflict, the document stays valid.',
  ),
  lifecycleException: text(
    'Class of dormancy exception of this proxy, an opaque name defined in the plugin configuration (`apigeeExplorer.dormancy.exceptions`). It can only make a verdict less severe.',
  ).optional(),
});

const spaceSchema = z.strictObject({
  id: z
    .string()
    .regex(ENTITY_NAME_PATTERN, {
      error:
        'must be 1 to 63 characters, letters and digits separated by "-", "_" or "." (it becomes the name of a catalog entity)',
    })
    .meta({
      description:
        'Identifier of the Space, unique in the document and case sensitive. It is the name of the catalog `System` (1 to 63 characters, letters and digits separated by "-", "_" or ".") and the value of the annotation `apigee.googleapis.com/space`.',
    }),
  title: text('Display name of the Space.'),
  description: text('Optional text shown with the Space.').optional(),
  owner: entityRef(
    'Catalog entity reference of the owning team, for example `group:default/team-a`. A bare name such as `team-a` is read as `group:default/team-a`.',
  ),
  domain: entityRef(
    'Optional catalog entity reference of the domain above the Space, for example `domain:default/domain-a`. A bare name is read as `domain:default/<name>`.',
  ).optional(),
  proxies: z
    .array(spaceProxySchema)
    .meta({
      description:
        'API proxies that belong to this Space by name. An explicit name wins over `proxyPatterns`.',
    })
    .optional(),
  proxyPatterns: z
    .array(
      text(
        'Pattern matched against proxy names. The matching syntax is fixed by the Spaces resolver, not by this contract.',
      ),
    )
    .meta({
      description:
        'Patterns that add proxies to this Space. A proxy matched by the patterns of two Spaces, or named in two Spaces, is reported as a conflict by the resolver and assigned to neither.',
    })
    .optional(),
});

/**
 * Zod contract of `spaces.json` (ADR 0002, ADR 0005): the source of the committed `spaces.schema.json`.
 *
 * @public
 */
export const spacesSchema = z
  .strictObject({
    schemaVersion: schemaVersionField,
    spaces: z.array(spaceSchema).meta({
      description:
        'The Spaces: groups of API proxies, each with an owner. A Space is a logical group defined by the adopter, independent of the native Spaces of Apigee.',
    }),
    extensions: z
      .record(z.string(), z.unknown())
      .meta({
        description:
          'Free-form object for data specific to your organisation. The plugin never reads it. It is the only place where unknown properties are accepted.',
      })
      .optional(),
  })
  .superRefine((doc, ctx) => {
    // Cross-field rule of ADR 0002 section 7: not expressible in JSON Schema.
    if (!Array.isArray(doc.spaces)) return;
    const first = new Map<string, number>();
    doc.spaces.forEach((space, index) => {
      const id = space?.id;
      if (typeof id !== 'string') return;
      const seen = first.get(id);
      if (seen === undefined) {
        first.set(id, index);
        return;
      }
      const firstPath = toPointer(['spaces', seen, 'id']);
      ctx.addIssue({
        code: 'custom',
        path: ['spaces', index, 'id'],
        message: `duplicate Space id "${id}": also used at ${firstPath}`,
        params: { related: [firstPath] },
      });
    });
  })
  .meta({
    title: 'Apigee Explorer spaces',
    description:
      'The Spaces file of the Apigee Explorer plugin: which API proxies belong to which Space (domain or team), and who owns it. Unknown properties are rejected, so that a typo fails in your CI. Not expressible in JSON Schema, enforced by the reader and the validation CLI: Space ids are unique in the document. A proxy named in two Spaces is not an error here: the resolver reports a conflict.',
  });

/**
 * A `spaces.json` document, as read.
 *
 * @public
 */
export type SpacesDocument = z.infer<typeof spacesSchema>;

/**
 * One Space of a {@link SpacesDocument}.
 *
 * @public
 */
export type SpaceDefinition = SpacesDocument['spaces'][number];

/**
 * Reads `spaces.json` from its text or from an already parsed value: typed data with warnings, or located errors.
 * A newer minor of major 1 is read with its unknown properties ignored (one warning each); an unsupported or
 * missing `schemaVersion`, a document over the size bound or that is not JSON is refused, nothing is loaded.
 *
 * @public
 */
export function parseSpaces(
  input: unknown,
  options?: ContractReadOptions,
): ContractParseResult<SpacesDocument> {
  return readContractDocument(spacesSchema, input, options);
}
