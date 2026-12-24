# @inixiative/rules-builder

> One of the [inixiative](https://www.inixiative.com) building blocks. Stop rediscovering what you need to build. See [all the projects](https://github.com/inixiative).

**Headless TypeScript builders for `@inixiative/json-rules` conditions, value expressions, categorizations, `@inixiative/permissions` action rules, entitlement grants, and transitions.** Every picker, relation hop, operator list, and validity flag reads the active **lens** (`@inixiative/json-rules`' view of your schema from one anchor model: which columns and relations a rule may name, plus any optional row `where`) and `@inixiative/json-rules`' per-type operator lists directly, so users can only author rules the engine can run.

No bundled UI framework. No hand-maintained field lists that drift from your schema. MIT licensed.

[Live playground](https://www.inixiative.com/rules-builder/) | [Full technical reference](./docs/REFERENCE.md) | [Verb catalog](./docs/VERBS.md)

## Entry points and rendering layers

The package separates headless state and schema logic from UI rendering across three entry points plus copy-paste renderers (see [Package entry points](./docs/REFERENCE.md#package-entry-points-and-dependencies) for the full export map):

| Layer | Import from | What it owns |
| --- | --- | --- |
| Core builders & React hooks | `@inixiative/rules-builder` | Pure descriptor builders (plain objects per control carrying `value`, `options`, `set()`, and `valid`), pure tree edits, and React state hooks for conditions, in-memory filtering, value expressions, and categorizations (plus all schema helpers). |
| Schema, views & decorations | `@inixiative/rules-builder/schema` | Lens views, per-scope field and operator surfaces, path descriptions, decorations, and default label tables (also re-exported from `.`). |
| Permissions, entitlements & transitions | `@inixiative/rules-builder/permissions` | Permission rules, entitlement grants (the operations, row condition, and lens one grant hands out), and transitions (which state changes an action allows, as `{ from, to }` predicates), authored against `@inixiative/permissions`. |
| Your UI components | Copy-paste from `examples/` | Render controls from descriptor trees. See [`RuleTree.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/RuleTree.tsx), [`RuleTreeShadcn.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/RuleTreeShadcn.tsx), and [`ActionRuleTree.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/ActionRuleTree.tsx). |

## Install

```bash
bun add @inixiative/rules-builder @inixiative/json-rules @inixiative/globals react
# or
npm install @inixiative/rules-builder @inixiative/json-rules @inixiative/globals react
```

- **Peer dependencies:** `react` (`^18.0.0 || ^19.0.0`), `@inixiative/json-rules` (`^4.15.4`), and `@inixiative/globals` (`^0.1.0`).
- **Optional peer dependency:** `@inixiative/permissions` (`^1.4.0`), required only when importing `@inixiative/rules-builder/permissions`. The main entry never imports it.
- **Direct runtime dependencies (installed automatically):** `@inixiative/field-map` (`^0.2.0`) and `es-toolkit` (`^1.54.0`).

## Lens-constrained authoring

A lens exposes only the anchor model's own columns until the source's narrowing turns relations on.

In a Prisma project, `bunx field-map generate --client node_modules/.prisma/client --out src/dbMap.ts --export dbMap` reads your generated Prisma client and emits a typed `FieldMap`. Below is a trimmed, hand-written equivalent for `Document` and `Organization`, paired with a `RuleBuilderSource`:

```ts
import type { FieldMap } from '@inixiative/field-map';
import type { Condition } from '@inixiative/json-rules';
import { buildRoot, describeScopeFields, resolve, viewRoot, type GroupNode, type LeafNode, type RuleBuilderSource } from '@inixiative/rules-builder';

const dbMap: FieldMap = {
  models: {
    Organization: {
      fields: {
        id: { kind: 'scalar', type: 'String', isId: true },
        name: { kind: 'scalar', type: 'String' },
        tier: { kind: 'enum', type: 'OrgTier' },
      },
    },
    User: {
      fields: {
        id: { kind: 'scalar', type: 'String', isId: true },
        email: { kind: 'scalar', type: 'String' },
      },
    },
    DocumentCollaborator: {
      fields: {
        id: { kind: 'scalar', type: 'String', isId: true },
        revokedAt: { kind: 'scalar', type: 'DateTime' },
        documentId: { kind: 'scalar', type: 'String' },
        document: { kind: 'object', type: 'Document', relationName: 'DocCollaborators', fromFields: ['documentId'], toFields: ['id'] },
        userId: { kind: 'scalar', type: 'String' },
        user: { kind: 'object', type: 'User', relationName: 'CollaboratorUser', fromFields: ['userId'], toFields: ['id'] },
      },
    },
    Document: {
      fields: {
        id: { kind: 'scalar', type: 'String', isId: true },
        title: { kind: 'scalar', type: 'String' },
        status: { kind: 'enum', type: 'DocStatus' },
        isPublic: { kind: 'scalar', type: 'Boolean' },
        score: { kind: 'scalar', type: 'Int' },
        organizationId: { kind: 'scalar', type: 'String' },
        organization: { kind: 'object', type: 'Organization', relationName: 'OrgDocuments', fromFields: ['organizationId'], toFields: ['id'] },
        collaborators: {
          kind: 'object',
          type: 'DocumentCollaborator',
          isList: true,
          relationName: 'DocCollaborators',
          annotations: { permissions: { down: ['user'] } }, // @inixiative/permissions: a permission rule may cross this list and read 'user' on each item; json-rules ignores it
        },
      },
    },
  },
  enums: { DocStatus: ['draft', 'published', 'archived'], OrgTier: ['free', 'pro', 'enterprise'] },
};

const documentSource: RuleBuilderSource = {
  maps: { db: dbMap },
  mapName: 'db',
  model: 'Document',
  narrowing: {
    root: {
      relations: {
        organization: {},
        collaborators: { relations: { user: {} } },
      },
    },
  },
};

let condition: Condition = {
  all: [{ field: 'status', operator: 'equals', value: 'published' }],
};
const commit = (next: Condition) => {
  condition = next;
};

const view = resolve(documentSource);
const surfaceOpts = { targets: ['toPrisma' as const] };
const fields = describeScopeFields(viewRoot(view), surfaceOpts);
const root = buildRoot(condition, view, fields, /* maxDepth */ 4, commit, { surfaceOpts }) as GroupNode;

const leaf = root.children[0] as LeafNode;
leaf.valid; // true
leaf.value?.input; // 'select' (derived from enum field + 'equals' operator)
leaf.value?.options?.map((o) => o.value); // ['draft', 'published', 'archived']

// Mutating a control computes the next Condition and passes it to `commit`:
leaf.field?.set('score');
// `condition` is now `{ all: [{ field: 'score', operator: 'equals', value: '' }] }`
```

- **`dbMap` fields:** `kind` is `'scalar'`, `'enum'`, or `'object'` (a relation); `isId` marks the primary key; `relationName` pairs both sides of a relation; `fromFields` and `toFields` name the foreign key and referenced column; `isList` marks a to-many relation; `enums` lists each enum's allowed values.
- **`maps` and `mapName`:** field maps keyed by name; `mapName: 'db'` picks the map that holds the anchor `model` (the same key becomes the `db:` prefix in permission resources).
- **`narrowing.root.relations`**: turns on `organization` and `collaborators` (with `user` under `collaborators`). Any relation left out of `narrowing` is absent from `fields` and rejected by `valid`.
- **`viewRoot(view)` and `as GroupNode`**: `viewRoot(view)` returns the anchor scope (`Document`); `buildRoot` returns a `BuilderNode`, which is a `GroupNode` here because `condition` is an `all` group.
- **`targets: ['toPrisma']` and `maxDepth: 4`**: `targets` limits operators to what every listed compiler (`check`, `toPrisma`, `toSql`) accepts and marks a node invalid otherwise (see [Per-control validity and compilation targets](./docs/REFERENCE.md#per-control-validity-and-compilation-targets)); `maxDepth` caps nested group depth before `GroupNode.canAddGroup` (whether the editor may add a nested group) becomes `false`.
- **`leaf.value.input`**: names the input to render (`'none'`, `'text'`, `'number'`, `'date'`, `'boolean'`, `'select'`, `'multiSelect'`, `'list'`, `'range'`, `'dateValue'`, `'dateWindow'`), paired with `text` (formatted string for inputs) and `parseText` (parses typed text into a number, boolean, or list). See [Value rendering and controls](./docs/REFERENCE.md#value-rendering-and-controls) for range and date-window controls.
- **Per-control validity & empty groups:** `leaf.valid` gates the whole row while `leaf.field.valid` and `leaf.value.valid` isolate invalid fields or out-of-set values. For empty-group preservation and pruning, see [`GroupNode`](./docs/REFERENCE.md#groupnode-kind-group).

### Wiring a React component (`useRuleBuilder`)

`useRuleBuilder` wraps `resolve`, `describeScopeFields`, and `buildRoot`, stripping the editor's per-node keys (`__id`, `__groupId`, `__facetId`) and stamping `coerceType` (recording a column's type on rules that need it so a string like `'2026-01-01'` evaluates as a date):

```tsx
import { useRuleBuilder, type BuilderNode, type LeafNode } from '@inixiative/rules-builder';

function DocumentRuleEditor() {
  const { root, value, validate } = useRuleBuilder({
    source: documentSource,
    targets: ['toPrisma'],
    defaultValue: { all: [{ field: 'status', operator: 'equals', value: 'published' }] },
  });

  return (
    <div>
      {root.kind === 'group' && (
        <>
          <select value={root.operator.value} onChange={(e) => root.operator.set(e.target.value as 'all' | 'any')}>
            {root.operator.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {root.children.map((child: BuilderNode) =>
            child.kind === 'leaf' ? (
              <LeafView key={child.id} node={child} />
            ) : (
              <div key={child.id}>
                {child.kind} rule {child.remove && <button onClick={child.remove}>Remove</button>}
              </div>
            ),
          )}
          <button onClick={root.addRule}>Add rule</button>
        </>
      )}
      <pre>{JSON.stringify({ valid: validate('toPrisma').ok, value })}</pre>
    </div>
  );
}

function LeafView({ node }: { node: LeafNode }) {
  if (node.leafKind === 'boolean' || !node.field || !node.operator || !node.value) {
    return (
      <button onClick={() => node.literal?.set(!node.literal.value)}>
        {node.literal?.value ? 'Always' : 'Never'}
      </button>
    );
  }
  const { field, operator, value } = node;
  return (
    <div>
      <select value={field.value ?? ''} onChange={(e) => field.set(e.target.value)}>
        {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <select value={operator.value ?? ''} onChange={(e) => operator.set(e.target.value)}>
        {operator.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {value.input === 'select' && value.options && (
        <select value={value.text} onChange={(e) => value.set(e.target.value)}>
          {value.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
      {value.input === 'number' && (
        <input type="number" value={value.text} onChange={(e) => value.set(value.parseText(e.target.value))} />
      )}
      <button onClick={node.remove}>Remove</button>
    </div>
  );
}
```

- `validate(target)` runs `@inixiative/json-rules`' `validateRule` for that compiler and returns `{ ok, errors }`; `value` is the clean, serializable `Condition`.
- A `LeafNode` is either a field comparison (`leafKind === 'field'`, populating `field`, `operator`, `value`) or a boolean literal `true` / `false` (`leafKind === 'boolean'`, populating `literal` for the toggle).
- For nested groups, list relations, implications, and every input type, see [`examples/RuleTree.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/RuleTree.tsx) and [`examples/RuleTreeShadcn.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/RuleTreeShadcn.tsx).

### Filtering rows already in memory

To filter rows already fetched into memory and build dropdown options from the values present in those rows, use [`useFilteredCollection`](./docs/REFERENCE.md#filtering-a-collection-in-hand-usefilteredcollection); for server-side database option queries and serialized client sources, see [Sourced fields](./docs/REFERENCE.md#sourced-fields-data-backed-options) and [`builderSource`](./docs/REFERENCE.md#source-and-view-helpers).

### Value expressions and categorizations

To author computed values (`evaluateValue`) or ordered if/then buckets (`categorize`) over the same lens sources, use `useValueExpressionBuilder` and `useCategorizationBuilder`; see [Value expressions and categorizations](./docs/REFERENCE.md#value-expressions-and-categorizations).

## Decorations

A **`Decoration`** hoists nested lens paths (`organization.tier`) up to the root selector as named facets and attaches display labels via `DecorationLabels` (`paths` for exact anchor-rooted paths; `models` for model-rooted keys like `'Organization'` or `'Document.status'` with optional per-value `values`), without changing emitted rule paths:

```ts
import { describeFacets, describeFieldPath, validateDecoration, type Decoration } from '@inixiative/rules-builder';

const documentDecoration: Decoration = {
  facets: [{ path: 'organization.tier', label: 'Organization tier' }],
  labels: {
    models: {
      Organization: { label: 'Org' },
      'Document.status': {
        label: 'Status',
        values: { published: { label: 'Published' } },
      },
    },
    paths: {
      'organization.tier': { label: 'Organization tier' },
    },
  },
};

validateDecoration(view, documentDecoration); // [] (valid, collision-free)

// Passed as `useRuleBuilder({ source: documentSource, decoration: documentDecoration })`, these facets lead the root field picker:
describeFacets(viewRoot(view), documentDecoration).map((f) => [f.name, f.label, f.kind]);
// [['organization.tier', 'Organization tier', 'Enum']]

describeFieldPath(viewRoot(view), 'organization.tier', documentDecoration.labels)?.labels; // ['Organization tier']
describeFieldPath(viewRoot(view), 'organization.name', documentDecoration.labels)?.labels; // ['Org', 'name']

const statusField = describeScopeFields(viewRoot(view), { labels: documentDecoration.labels }).find(
  (f) => f.name === 'status',
);
statusField?.label; // 'Status'
statusField?.enumLabels; // { published: 'Published' }
```

Decorations also support branch, collection, preset, and per-model facets; see [Decorations](./docs/REFERENCE.md#decorations-hoisting-relabeling-presets-and-path-descriptions).

## Permission rules

`@inixiative/rules-builder/permissions` authors `@inixiative/permissions` schemas directly against the engine's own lenses so the UI offers only rules `validateActionRule` accepts. In `schema.prisma`, annotating a list relation with `@permissions(down: [...])` (captured in `dbMap` as `annotations: { permissions: { down: ['user'] } }`) tells `@inixiative/permissions` which child lists a rule may cross:

```prisma
model Document {
  id            String                 @id
  /// @permissions(down: [user])
  collaborators DocumentCollaborator[]
}
```

Pass `dbMap` inside a `SchemaMap` to `buildActionRoot`:

```ts
import type { ActionRule, SchemaMap } from '@inixiative/permissions';
import { buildActionRoot, type ActionLeafNode } from '@inixiative/rules-builder/permissions';

const schemaMap: SchemaMap = {
  fieldMaps: { db: dbMap },
  permissions: {
    'db:Organization': { actions: { own: null, manage: 'own', read: 'manage' } },
    'db:Document': {
      actions: { manage: { rel: 'organization', action: 'manage' }, read: { rel: 'organization', action: 'read' } },
    },
  },
};

let readRule: ActionRule = { rel: 'organization', action: 'read' };
const rebuild = () =>
  buildActionRoot(readRule, {
    schemaMap,
    resource: 'db:Document',
    action: 'read',
    commit: (next) => { readRule = next; },
  }) as ActionLeafNode;

const actionNode = rebuild();
actionNode.issues; // [] (populated from validateActionRule)
actionNode.rel?.segments[0].options.map((o) => o.value); // ['organization']
actionNode.rel?.action.options.map((o) => o.value); // ['own', 'manage', 'read']

// Switching to a list arm offers only declared `@permissions(down: [...])` lists:
actionNode.kind.set('list');
rebuild().list?.relation.options.map((o) => o.value); // ['collaborators']

// Readable if any active collaborator's user has an `@acme.com` address:
readRule = {
  rel: 'collaborators',
  arrayOperator: 'any',
  condition: {
    rule: {
      all: [
        { field: 'id', operator: 'exists' },
        { field: 'revokedAt', operator: 'equals', value: null },
        { field: 'user.email', operator: 'endsWith', value: '@acme.com' },
      ],
    },
  },
};
rebuild().list?.condition?.issues; // []

// Dropping `id exists` fails because a bare null check also matches missing rows:
readRule = {
  rel: 'collaborators',
  arrayOperator: 'any',
  condition: { rule: { field: 'revokedAt', operator: 'equals', value: null } },
};
rebuild().list?.condition?.issues.map((i) => i.code); // ['nullCheckWithoutRowKey']
```

- **Rule arms in `schemaMap.permissions`:** `null` denies unless granted directly by a role or entitlement; a string names another action on the same resource (`manage: 'own'` means whoever may `own` an `Organization` may `manage` it); `{ rel: 'organization', action: 'read' }` means you may read a `Document` if you may read its `Organization`.
- **Descriptor controls:** `buildActionRoot` returns an `ActionRuleNode` (an `ActionLeafNode` here because `readRule` is a single arm, not an `any`/`all` group); `actionNode.kind` switches the arm (`'rule'`, `'rel'`, `'list'`, `'delegate'`, `'any'`, `'all'`, `'allow'`, `'deny'`); `rel.segments[i]` is the hop picker at depth `i`; `rel.action` picks the target resource's action; `list.relation` picks the declared list.
- **Engine-derived pickers:** relation hops come from `relationHopsFrom`, and list arms come from `declaredListsOf`. Inside `collaborators`, `{ rule }` leaves run with positive operators only (operators that never hold on a missing value), so `revokedAt equals null` requires `id exists` beside it.

For full-schema editing (`usePermissionBuilder`), single-rule hooks (`useActionRuleBuilder`), entitlement grants (`buildEntitlementGrantRoot`), and transitions (`useTransitionBuilder`), see [Permissions, entitlements, and transitions](./docs/REFERENCE.md#permissions-entitlements-and-transitions-inixiativerules-builderpermissions).

## How it composes

Trace one schema declaration from Prisma to a rendered dropdown and back to runtime enforcement:

1. [`@inixiative/field-map`](https://github.com/inixiative/field-map) reads your generated Prisma client into `dbMap`, carrying `enums.DocStatus` and `Document.collaborators`' annotations.
2. [`@inixiative/json-rules`](https://github.com/inixiative/json-rules) turns `dbMap` and `documentSource.narrowing` into a lens that admits `Document.status` and compiles rules for `check`, `toPrisma`, and `toSql` (the `targets` values).
3. [`@inixiative/permissions`](https://github.com/inixiative/permissions) reads the same `dbMap` inside `SchemaMap` to derive the hop and list pickers above plus `lensesAtRow` (the lens a `{ rule }` leaf is judged in), and supplies `permissionRuleOptions()` (positive operators and the row's `id` column).
4. `@inixiative/rules-builder` projects those lenses and enums into descriptor trees (`leaf.value.options`, `actionNode.rel.segments[0].options`) that your React UI renders as `<select>` controls.
5. Your server passes the edited `SchemaMap` to `makeRebacCheck(schemaMap)` (which returns the runtime check that answers whether an actor may take an action on a record), and the authored `Condition` to `@inixiative/json-rules`' `toPrisma`.

## Footprint

`v0.42.0`: 7,953 lines (316 KB) of production TypeScript across 44 files in `src/`; 11,538 lines (433 KB) across 48 test files (568 tests, 1,807 assertions).

## Contributing

Contributions are welcome. Read the [contributing guide](https://github.com/inixiative/.github/blob/main/CONTRIBUTING.md) before you open a pull request. Aron Greenspan and the inixiative project own inixiative. You keep ownership of what you contribute and give them full rights to use it under the contributor agreement.

## License

MIT
