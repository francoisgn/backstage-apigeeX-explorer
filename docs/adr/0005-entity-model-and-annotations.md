# 0005 — Entity model: a Space is a `System`, a proxy is a `Resource`; annotation prefix `apigee.googleapis.com/`

**Status:** Proposed — 2026-11-28; annotation prefix `apigee.googleapis.com/` accepted by the operator (#6 DEC-5), the emitted kind awaits #5 (DEC-4)

## Context

The UI is a tab on the entity that stands for a Space and a card on the entities that stand for an API. The plugin
must work in two situations: the adopter already has catalog entities (and only wants to link them), or has none
for Apigee (and wants them created from `spaces.json`).

Facts (read 2026-11-28):

- "A system … is a collection of resources and components that exposes one or several public APIs"; domains "group
  a collection of systems that share terminology"; "A group describes an organizational entity, such as … a team"
  ([System model](https://backstage.io/docs/features/software-catalog/system-model)).
- `System`: `spec.owner` required, `spec.domain` optional. `API`: `spec.type`, `spec.lifecycle`, `spec.owner` and
  **`spec.definition` required**. `Resource`: "the infrastructure a system needs to operate", `spec.type` and
  `spec.owner` required, `spec.system` optional. `Component`: `spec.type`, `spec.lifecycle`, `spec.owner` required.
  `metadata.name`: 1 to 63 characters, `[a-zA-Z0-9]` separated by `-`, `_` or `.`
  ([Descriptor format](https://backstage.io/docs/features/software-catalog/descriptor-format)).
- Annotation keys: optional prefix that "must be a lowercase domain name", a slash, a name; `backstage.io/` is
  reserved for Backstage core; annotations are for "linking to external systems" (same page).
- Well-known annotations use the domain of the external system, including an API host:
  `github.com/project-slug`, `sonarqube.org/project-key`, `graph.microsoft.com/tenant-id`
  ([Well-known annotations](https://backstage.io/docs/features/software-catalog/well-known-annotations)).
- Entities emitted by a provider "must include the `backstage.io/managed-by-location` and
  `backstage.io/managed-by-origin-location` annotations"; a `locationKey` resolves conflicts
  ([Custom entity providers](https://backstage.io/docs/features/software-catalog/external-integrations/entity-providers)).
- Apigee has its **own** feature named Spaces: "identity-based isolation and grouping of API resources within an
  Apigee organization", at most 20 per organisation, holding proxies, shared flows and API products; `ApiProxy` has
  a `space` field and `apis.list` a `space` filter
  ([Spaces overview](https://docs.cloud.google.com/apigee/docs/api-platform/system-administration/spaces/apigee-spaces-overview),
  [ApiProxy](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest/v1/organizations.apis)).
- The Apigee service is `apigee.googleapis.com`
  ([REST reference](https://docs.cloud.google.com/apigee/docs/reference/apis/apigee/rest)).

## Options

### What a Space maps to

1. **`System`** (chosen): a set of APIs behind one owner, with an entity page that takes tabs; matches the brief
   ("tab on System / Space").
2. **`Domain`**: larger than a team's set of APIs in the Backstage model; adopters use it above Systems. Kept as an
   optional `domain` property of a Space, not as the mapping.
3. **`Group`**: an organisational unit, not a set of software. A Space *has* an owner Group; it is not one.
4. **A custom kind `ApigeeSpace`**: needs a processor, custom pages and breaks every existing catalog view. Rejected.

### What a proxy maps to, when the provider creates entities

1. **`API`**: natural name, but `spec.definition` is required and the Management API metadata does not give one;
   a placeholder definition would be a false statement in the catalog. Rejected as the emitted kind.
2. **`Component`**: a proxy is deployed software, but `lifecycle` is required and unknown, and adopters usually
   model the backend service as the Component. Rejected.
3. **`Resource` of type `apigee-api-proxy`** (chosen): owner and system are all it needs; nothing is invented.

### Annotation prefix

1. **`apigee.googleapis.com/`** (chosen): the service name of the system the annotation links to, a lowercase
   domain, same pattern as `graph.microsoft.com/…`.
2. **`apigee.cloud.google.com/`**: not a name Google uses for the service; no advantage.
3. **`cloud.google.com/apigee-…`**: flat names under a prefix shared with every other Google Cloud product.
4. **`apigee.com/`**: the historic product domain, not the Apigee X API.
5. **A project-owned prefix** (`apigee-explorer.io/…`): no collision risk, but a domain nobody owns and less
   discoverable. Rejected; the collision risk with a future official plugin is accepted and listed below.

## Decision

1. **A product Space is a logical group defined by the adopter**, independent from Apigee's native Spaces. Sources,
   merged in this order (later wins per proxy, conflicts reported by the resolver of ADR 0004):
   1. catalog annotations on existing entities;
   2. `spaces.json` (ADR 0002).
2. **Annotations** (the only ones the plugin reads):

   | Annotation | On | Value |
   |---|---|---|
   | `apigee.googleapis.com/organization` | any | Apigee organisation; optional when one organisation is configured |
   | `apigee.googleapis.com/space` | `System` | Space id: the Space tab shows on this entity, and only on `System` entities that carry it |
   | `apigee.googleapis.com/proxy-name` | `API`, `Component`, `Resource`, `System` | one proxy name, or several separated by commas: on `API`, `Component` and `Resource` the card shows on this entity; on a `System` that carries `…/space`, the proxies are members of that Space (no card) |
   | `apigee.googleapis.com/lifecycle-exception` | `API`, `Component`, `Resource` | exception class (ADR 0004) |

   **Annotation-only adoption** (no `spaces.json`): the `System` carries `…/space`; its proxies are those named by
   `…/proxy-name` on the System itself and on the entities whose `spec.system` is that System. The backend reads
   these from the catalog on a schedule (LOT-034) and ignores the entities emitted by its own provider, so the two
   never feed each other.
3. **Optional EntityProvider** (catalog module, ADR 0001), off unless installed and enabled. For each Space of
   `spaces.json` it emits a `System` (`metadata.name` = Space id, `title`, `description`, `spec.owner` = the Space
   `owner`, `spec.domain` when given, `metadata.links`), and for each proxy a `Resource` (`spec.type:
   apigee-api-proxy`, `spec.owner` = the Space owner, `spec.system` = the Space) with the annotations above. It
   never emits `Group`, `Domain`, `API` or `Component`: those stay the adopter's.
   - **Identities are scoped by organisation.** Backstage names are unique per kind within a namespace, and the
     namespace defaults to `default`
     ([descriptor format](https://backstage.io/docs/features/software-catalog/descriptor-format/)); a `locationKey`
     only decides which source may update an entity, it does not separate identities
     ([entity providers](https://backstage.io/docs/features/software-catalog/external-integrations/entity-providers/)).
     Every emitted entity therefore has `metadata.namespace` = the Apigee organisation name, a `System` is emitted
     per organisation in which its Space has proxies, and every `spec.system` is the full reference
     `system:<organization>/<space-id>`. The same Space id or proxy name in two organisations gives two distinct
     entities. An organisation name that is not a valid namespace (`[a-zA-Z0-9]` sequences separated by `-`, at most
     63 characters) is reported and nothing is emitted for it; it is never renamed.
   - **Every relation target is emitted as a full reference `kind:namespace/name`** (`spec.owner`, `spec.domain`,
     `spec.system`). Backstage resolves a shorthand reference by context: the default kind depends on the field
     (`Group` for `spec.owner`, `System` for `spec.system`, `Domain` for `spec.domain`) and the default namespace of
     these three fields is the referencing entity's own ("Same as this entity, typically `default`",
     [descriptor format](https://backstage.io/docs/features/software-catalog/descriptor-format/)), while references
     exchanged between systems "should always be complete"
     ([entity references](https://backstage.io/docs/features/software-catalog/references/)). Since emitted entities
     live in the organisation's namespace, a bare value would otherwise point into it. A bare value from
     `spaces.json` is normalised with the kind of the field (`group` for an owner, `domain` for a domain) and the
     namespace `default` unless the value names one: owner `team-a` becomes `group:default/team-a`, never
     `group:<organization>/team-a`.
   - **One provider instance per configured organisation**, each with its own stable `getProviderName`
     `apigee-explorer:<organization>`, and a `full` mutation per instance holding only that organisation's
     entities. A `full` mutation "replaces the entire bucket contents" of the provider instance, whose bucket is
     "identified by the stable name returned from getProviderName"; a `locationKey` is only "a conflict resolution
     key" and does not separate buckets
     ([entity providers](https://backstage.io/docs/features/software-catalog/external-integrations/entity-providers/)).
     One instance per organisation therefore means one organisation's run never removes another's entities, and an
     organisation whose inventory cannot be read keeps its previous entities while the others refresh. An
     organisation removed from (or renamed in) the configuration leaves an orphaned provider whose entities the
     catalog removes by default, unless the adopter sets `catalog.orphanProviderStrategy: keep`
     ([catalog configuration](https://backstage.io/docs/features/software-catalog/configuration/)). Each entity has
     `locationKey` `apigee-explorer:<organization>` and location annotations `url:` pointing at the Apigee
     organisation.
   - Proxy names that are not valid entity names are skipped and reported; nothing is silently renamed.
   - If an organisation's inventory cannot be read, its instance applies no mutation (the catalog keeps that
     organisation's previous entities).
   - Unassigned proxies are emitted only when `emitUnassigned: true`, with the configured default owner.
4. **Owner** is an entity reference (`group:default/<team>`) required for each Space in `spaces.json`; the UI's
   "Owner" action link goes to that entity.
5. **Action links** are built from URL templates in configuration (`apigeeExplorer.links.<name>`) with
   placeholders `{organization}`, `{environment}`, `{proxy}`, `{revision}`; the "IaC source" link is the
   `sourceUrl` of the desired state. **No URL template ships in code** (ADR 0007): a link whose template is not
   configured is not rendered. Templates must be `https:` and may use placeholders only in the path and query.
6. The UI always says "Space" for the product concept and "Apigee Space" for the native one.

## Consequences

- Adopters with a mature catalog add two annotations and install no provider; adopters with nothing get Systems and
  Resources from one JSON file.
- API entities with real OpenAPI definitions remain possible: the adopter owns them and links them by annotation.
- `Resource` entities for hundreds of proxies appear in the catalog; the provider is opt-in for that reason.
- If Google or the Backstage community later publishes annotations under `apigee.googleapis.com/` with other
  meanings, a superseding ADR renames ours and the reader accepts both for a deprecation period.

## Open questions

- **Native Apigee Spaces as a third source** (operator): reading `ApiProxy.space` would give Spaces with no file to
  maintain, for organisations that use the feature (20 Spaces at most, IAM-oriented). It adds a naming collision in
  the UI and a third precedence rule. Proposed: not in 0.1.0; a lot is added if the operator wants it.
- **`Resource` versus `API`** for provider-emitted proxies (operator): the brief speaks of a card on API/Component;
  the card is delivered on those kinds through the annotation, and the provider emits `Resource`. Confirm.
- Console deep-link patterns for a proxy, an environment and a deployment: not documented on the pages read. They
  are adopter configuration (ADR 0007); if a maintainer verifies a pattern on a real console (LOT-015), it is shown
  as a commented example in `templates/app-config.example.yaml`, never as a default in code.
- **Annotation prefix** `apigee.googleapis.com/` instead of the brief's `apigee.cloud.google.com/…` (operator,
  DEC-5).
