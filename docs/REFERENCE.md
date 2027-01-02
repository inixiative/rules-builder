# @inixiative/rules-builder technical reference

> Full reference manual for [`@inixiative/rules-builder`](../README.md). Start with the [README](../README.md) for the guided overview and [VERBS.md](./VERBS.md) for the verb catalog checked by `test/verbs.test.ts`. Examples below reuse `dbMap` and `documentSource` from the README (`Document`, `Organization`, `DocumentCollaborator`, and `User`).

## Package entry points and dependencies

`@inixiative/rules-builder` ships three entry points:

| Entry point | Purpose | Runtime dependency on `@inixiative/permissions` |
| --- | --- | --- |
| `@inixiative/rules-builder` | Condition builder (`useRuleBuilder`, `useFilteredCollection`, `buildRoot`), value-expression and categorization builders, lens views, decorations, pure tree edits, and `SavedRule` serialization. | Never imported. |
| `@inixiative/rules-builder/schema` | View resolution, `describeScopeFields`, `describeFieldPath`, `lensScopeSurface`, `useLensScopeSurface`, `Decoration` helpers, and label tables (`OPERATOR_LABELS`, `AGGREGATE_MODE_LABELS`, `CONTROL_LABELS`). | Never imported. |
| `@inixiative/rules-builder/permissions` | Permission schema and action-rule builders (`usePermissionBuilder`, `useActionRuleBuilder`, `buildActionRoot`), entitlement grant builder (`buildEntitlementGrantRoot`), transition builder (`useTransitionBuilder`), and pure action-tree helpers. | Required (optional peer dependency `^1.4.0`). |

Direct runtime dependencies (`@inixiative/field-map` `^0.2.0` and `es-toolkit` `^1.54.0`) install automatically. Peer dependencies are `react` (`^18.0.0 || ^19.0.0`), `@inixiative/json-rules` (`^4.15.4`), `@inixiative/globals` (`^0.1.0`), and optionally `@inixiative/permissions` (`^1.4.0`).

## Architecture: headless descriptors and copy-paste renderers

Every editor in this package splits into two layers:

1. **Pure descriptor builders (`build*Root`)**: take the current JSON value, a resolved `LensView` (or `SchemaMap`), and a `commit(next)` callback, returning a tree of plain descriptor objects with pickable options, validity flags, and bound action callbacks.
2. **React hooks (`use*Builder`)**: hold the JSON state (or forward controlled edits via `onChange`), memoize lens resolution, strip editor metadata (`__id`, `__groupId`, `__facetId`), and stamp `coerceType` from the narrowed lens on emit.

The package renders no DOM elements. Three copy-paste reference renderers live under `examples/` (not exported from the package):

- [`examples/RuleTree.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/RuleTree.tsx): plain React renderer implementing the full `ValueControl.input` matrix, groups, arrays, aggregates, windows, scope refs, facets, presets, and `IfNode`.
- [`examples/RuleTreeShadcn.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/RuleTreeShadcn.tsx): shadcn/ui renderer implementing the same matrix.
- [`examples/ActionRuleTree.tsx`](https://github.com/inixiative/rules-builder/blob/main/examples/ActionRuleTree.tsx): reference renderer for `ActionRuleNode` trees from `usePermissionBuilder` and `useActionRuleBuilder`.

## Lens views and sources

### Relations are off until a narrowing turns them on

In `@inixiative/json-rules`, relations are off by default: a bare `RuleBuilderSource` offers only the anchor model's scalar and enum columns. The source's `narrowing` (its first layer) turns relations on either along explicit paths (`root.relations`) or wherever a model is visited (`mapDefaults[map].models[Model].relations`). Model-default turn-ons grow a tree from the anchor and each spelled path (each model once, at its nearest reach), so a second path to a model is spelled under `root.relations`:

```ts
import type { RuleBuilderSource } from '@inixiative/rules-builder';

// Model-default turn-on (reusing `dbMap` from README.md): turns on `organization`
// wherever `Document` is visited, instead of spelling paths under `root.relations`.
const mapDefaultSource: RuleBuilderSource = {
  maps: { db: dbMap },
  mapName: 'db',
  model: 'Document',
  narrowing: {
    mapDefaults: {
      db: { models: { Document: { relations: { organization: {} } } } },
    },
  },
};
```

`narrowing` accepts a single parent-less `NarrowingLayer` (`Omit<LensNarrowing, 'parent'>`) or an ordered array of layers, outermost first, each narrowing the layer before it. The builder attaches the base lens as the first layer's parent via `composeNarrowed(source)`.

The builder reads each scope through `LensView.visit(at)`, which resolves visits on demand via `@inixiative/json-rules`' `lensVisit` without enumerating the entire schema. An element scope reads the visit at its relation's dotted path from the anchor (for example, `Document.collaborators`). Validation (`validateRuleInLens`, `validateRule`), coercion (`coerceRule`), and description (`describeRule`) always run against the narrowed lens (`view.lens`), never against a projected model surface.

### Source and view helpers

- `composeNarrowed(source)`: composes a `RuleBuilderSource` and its narrowing layer(s) into a `Lens | LensNarrowing`.
- `resolve(source, { sourceValues? })`: returns a `LensView` (`{ lens, mapName, model, visit(at) }`) where `sourceValues` attach each sourced field's fetched options at its own dotted path.
- `createView(lensOrNarrowing, { sourceValues? })`: builds a `LensView` over an existing `Lens` or `LensNarrowing`.
- `withAllRelations(source)`: turns every relation on in the first narrowing layer (model defaults for every model, anchor's own relations at `root.relations`, plus any deeper paths spelled in later layers), leaving later layers' picks, omits, and clamps intact.
- `rawView(source)`: shorthand for `createView(composeNarrowed(withAllRelations(source)))`. Represents a raw record with every column and relation turned on (used when no narrowing lens is passed, such as default transition predicates).
- `builderSource(lens, options?)`: reads a `Lens | LensNarrowing` path by path into a serializable `LensBuilderSource` (`{ maps, mapName, model, narrowing: { root } }`). It folds `projectLens(..., { by: 'model' })` with one narrowing layer spelling exact per-path `picks`, `enumPicks`, and `relations`, shipping no `where` clamps and no bridges. Use this when a server sends a builder schema to a client.
- `viewRoot(view)`: returns the anchor `ViewAt` (`{ view, at: view.model }`).
- `viewAt(scope, path)`: descends a dotted relation path below `scope`.
- `visitOf(scope)`: returns the `ViewVisit` (`{ mapName, model, fields }`) at `scope`, or `undefined` if the lens hides that path.
- `describeScopeFields(scope, opts?)`: returns `BuilderField[]` for one scope, intersected across `opts.targets`, filtered by `opts.positive`, and decorated with `opts.labels` (`DecorationLabels`). Each of a field's `options` carries the label `opts.labels` gives its value. A list of related rows offers every array operator (none where `opts.targets` include `'toSql'`, which never reads a relation's rows), and a list of plain values `empty` and `notEmpty`.
- `valueShapeForOperator(operator, family)`: delegates to `@inixiative/json-rules` `getValueShape(operator, family)` where `family` is `'field' | 'date' | 'array'`.

### Sourced fields (data-backed options)

A narrowing can declare `sources` for fields whose option set comes from distinct column values after an eligibility `where`. `@inixiative/json-rules` compiles and materializes those queries; your server executes each Prisma query and passes the resulting `SourceValues[]` into `useRuleBuilder` or `resolve`:

```tsx
import { materializeSourceQuery, toSourceQueries } from '@inixiative/json-rules';
import { composeNarrowed, useRuleBuilder, type RuleBuilderSource, type SourceValues } from '@inixiative/rules-builder';

const sourcedDocuments: RuleBuilderSource = {
  ...documentSource,
  narrowing: { root: { sources: { title: true } } },
};

// Server side: materialize distinct options for each sourced field
async function loadDocumentSourceValues(
  queryModel: (model: string, args: unknown) => Promise<Record<string, unknown>[]>,
): Promise<SourceValues[]> {
  const lens = composeNarrowed(sourcedDocuments);
  const now = new Date('2026-12-21T00:00:00Z');
  return Promise.all(
    toSourceQueries(lens, { now }).map(async (q) =>
      materializeSourceQuery(q, await queryModel(q.model, q.prisma), { lens, now }),
    ),
  );
}

// Client side: pass fetched sourceValues to useRuleBuilder
function DocumentSourcedEditor({ sourceValues }: { sourceValues: SourceValues[] }) {
  const { root } = useRuleBuilder({ source: sourcedDocuments, sourceValues });
  return <pre>{root.kind}</pre>;
}
```

Sourced options attach to the visit at their own path: the picker offers them at that path and `LeafNode.value.valid` (folded into `LeafNode.valid`) holds the value to that fetched set, while another visit to the same model keeps its own declared options. For collections already in memory, use `materializeSources(lens, rows, { now })` from `@inixiative/json-rules` or [`useFilteredCollection`](#filtering-a-collection-in-hand-usefilteredcollection).

#### A related record, picked by name

A to-one relation has no operators, so a picker does not list one. Where its key (the related column it is joined on) has a source, the picker lists the key, under the relation's name:

```ts
import type { RuleBuilderSource } from '@inixiative/rules-builder';

// `Member.badges` is a list of `MemberBadge` rows, each pointing at one `Badge`.
const memberSource: RuleBuilderSource = {
  ...memberLens,
  narrowing: {
    root: {
      relations: {
        badges: {
          relations: { badge: { picks: ['id', 'name'], sources: { id: { label: 'name' } } } },
        },
      },
    },
  },
};

// In the condition on `badges` the picker offers "badge", its value picked from the badges' names:
// { field: 'badges', arrayOperator: 'any', condition: { field: 'badge.id', operator: 'equals', value: 'b1' } }
```

It is offered at the root and in the rules on a list, after the scope's own fields, once the source's values are fetched. A new rule starts on it where the scope has no column of its own. A branch facet lists the key among its columns instead, by the key's own name. It is not a column to order by, to aggregate or to compare with, which would read the key and not the name. `labels.models` renames it (`'MemberBadge.badge': { label: 'Badge' }`). A facet for the key (`badge.id`) or for the relation (`badge`) is offered in its place.

## Condition builder (`useRuleBuilder` and `buildRoot`)

### Hook options and return value

`useRuleBuilder(opts: UseRuleBuilderOptions)` returns `UseRuleBuilder`:

**Options (`UseRuleBuilderOptions`):**

| Option | Type | Description |
| --- | --- | --- |
| `source` | `RuleBuilderSource` | Field maps, optional bridges, anchor `mapName` / `model`, and optional `narrowing`. |
| `sourceValues` | `SourceValues[]` | Optional fetched option sets for sourced fields. |
| `targets` | `RuleTarget[]` | Compilation targets (`'check'`, `'toPrisma'`, `'toSql'`). Defaults to `['check']`. Intersects offered operators, aggregate modes, path refs, and target validity checks. |
| `positive` | `false \| 'strict' \| 'guardedExclusions'` | json-rules' `positive` option. `'strict'` offers only positive operators (none that hold on missing values) and no list (a preset over one is still offered), and marks negated rules, array rules, and implications invalid. `'guardedExclusions'` also offers `notEquals` and `notIn` on the row's own columns; one is valid with a literal value and an `exists` on the same column, both in the rule's outer `all`. |
| `defaultValue` | `Condition` | Uncontrolled initial value read once at mount. Use `key` or `setCondition` to reseed. |
| `empty` | `Condition` | Scaffold used when `defaultValue` is `undefined` or `setCondition(undefined)` is called. Defaults to `{ all: [] }`. |
| `onChange` | `(clean: Condition) => void` | Fires after edits with editor metadata stripped and `coerceType` stamped. |
| `operatorLabels` | `Partial<Record<keyof typeof OPERATOR_LABELS, string>>` | Per-operator display overrides over `OPERATOR_LABELS`. |
| `controlLabels` | `{ [Table in keyof ControlLabels]?: Partial<ControlLabels[Table]> }` | Display overrides over `CONTROL_LABELS`. |
| `decoration` | `Decoration` | Optional hoisted facets, per-model facets, and `DecorationLabels`. |
| `maxDepth` | `number` | Maximum group nesting depth before `canAddGroup` becomes `false`. Defaults to `4`. |

**Return value (`UseRuleBuilder`):**

- `value`: clean, serializable `Condition` (editor metadata stripped via `stripMeta`, values stamped via `coerceRule(condition, lens)`).
- `root`: `BuilderNode` (`GroupNode | LeafNode | ArrayNode | IfNode`). Never force-wrapped: a bare leaf or boolean literal stays bare at the root.
- `lens`: the composed narrowed lens (`Lens | LensNarrowing`).
- `view`: the resolved `LensView`.
- `setCondition(clean: Condition | undefined)`: reseeds the editor tree (`undefined` resets to `empty`).
- `validate(target: RuleTarget)`: runs `@inixiative/json-rules`' `validateRule(value, { target, positive })` with the narrowed lens's root schema and the builder's own `positive`.
- `describe()`: runs `describeRule(value, lens)`.

**Pure root builder:**

```ts
buildRoot(
  root: Condition | undefined,
  view: LensView,
  fields: BuilderField[],
  maxDepth: number,
  commit: (next: Condition) => void,
  opts?: { decoration?: Decoration; surfaceOpts?: SurfaceOptions },
): BuilderNode
```

`SurfaceOptions` accepts `{ targets?, positive?, rowKey?, labels?, operatorLabels?, controlLabels? }`. When `positive` is paired with `rowKey` (for example, `'id'`), a null check beside an `exists` check on that row's key is valid, and leaves are judged in the context of the whole rule rather than in isolation.

### Descriptor node types

#### `GroupNode` (`kind: 'group'`)

- `id`, `path` (`RulePath`), `depth`
- `operator`: `{ value: 'all' | 'any', set(op), options: PickOption<'all' | 'any'>[] }`
- `children`: `BuilderNode[]`
- `warnWhenEmpty`: `boolean`. `true` for authored empty groups (`all: []` always matches; `any: []` never matches). `false` for non-empty groups, absent/invalid sub-condition placeholders, and the rows of a facet whose hidden identity clauses still apply (still `true` if a faceted group's user-rows tail is `any: []`).
- `addRule()`, `addGroup()`, `canAddGroup`
- `label?`: anchor model label (from `labels.models`) or branch facet label
- `hoist?` (`HoistBadge`), `atomic?`, `variables?` (`VariableControl[]`), `facetMode?` (`FacetModeControl`)
- `selectors?` (`FacetSelector[]`), `selectorClauses?` (`BuilderNode[]`), `setSelectorClause?(field, value | null)`
- `remove?`: omitted on the root group and on one that is a rule's `if` or `then`

**Empty groups on emit:** `useRuleBuilder`, `cleanValue`, and `cleanCategorization` preserve authored empty groups verbatim instead of pruning them silently. Emptying an optional array/aggregate `filter` or aggregate `condition` back to `{ all: [] }` in the builder drops that optional key at the edit seam so compiled targets stay valid. Call `trimEmptyGroups(condition)` explicitly when you want meaning-preserving cleanup.

#### `LeafNode` (`kind: 'leaf'`)

- `id`, `path`, `depth`, `valid`, `remove()`
- `leafKind`: `'field' | 'boolean'`, plus `setLeafKind('field' | 'boolean')`
- `literal?`: present when `leafKind === 'boolean'` (`{ value: boolean, set(v), options: PickOption[] }`)
- `field?` (`FieldControl`): present when `leafKind === 'field'` (`{ value?, options, set(name), valid, acceptsSubPath?, subPath?, setSubPath? }`). When the selected column is `Json`, `acceptsSubPath` is `true` and `setSubPath` composes `base.subPath` (`meta.color`, `meta["a.b"]`). A loaded rule on a column the picker does not offer (`account.name`, `account["name"]`) has that column's operators and value input, and the column is one of `options`, so a select shows it.
- `operator?` (`OperatorControl`): `{ value?, options, set(op) }`. Switching operators across incompatible operand classes (scalar vs range vs list vs dateValue vs dateWindow) clears the stale operand; switching within the same class preserves it.
- `value?` (`ValueControl`): value input descriptor, modes, and options (see [Value rendering and controls](#value-rendering-and-controls)).
- `hoist?`, `atomic?`, `variables?`, `scopes?` (`ScopeOption[]`, enclosing array-element scopes).

#### `ArrayNode` (`kind: 'array'`)

Represents either an element rule (`arrayOperator` present) or an aggregate rule (`aggregate` present):

- `id`, `path`, `depth`, `field` (`FieldControl`), `relation?`, `scopes?`, `valid`, `remove()`
- **Element rules (`arrayOperator`):**
  - Presence: `empty` / `notEmpty`
  - Count: `atLeast` / `atMost` / `exactly` (populates `count: { value?, set(n) }`)
  - Predicate: `all` / `any` / `none` (populates `condition: GroupNode`, scoped to the related model)
  - `arrayOperator.hidden`: `true` on hoisted collection facets so renderers can place the traversal operator behind an advanced toggle
- **Aggregate rules (`aggregate: AggregateControl`):**
  - `mode` (`'sum' | 'avg' | 'pick'`), `setMode(mode)`, `modeOptions` (intersected across `targets`; `pick` is `check()` only)
  - `field`: picker over the related model's columns (`value?`, `options`, `set`, `valid`, `compilesToPrisma?`; `options` is empty for a scalar list)
  - `operator`: comparisons from `@inixiative/json-rules` `getAggregateOperators` (a `take: 1` `pick` compares as its column type; a multi-value `pick` takes `contains` / `notContains`)
  - `value`: typed threshold control (`Pick<ValueControl, 'current' | 'shape' | 'kind' | 'options' | 'valid' | 'set' | keyof ValueInputControl>`)
- **Condition:** `condition?` (`GroupNode`): what the elements are held to (`all` / `any` / `none`), or which of them a count or an aggregate reads. An aggregate offers it where every target takes one, which `toSql` does not, or where the rule has one.
- **Windowing:**
  - `filter?` (`GroupNode`, plus `removeFilter?`): pre-filter elements before applying the operator or aggregate (offered where every target takes a `filter`, which `toSql` does not, or where one refuses the window already authored)
  - `window?` (`WindowControl`): `orderBy`, `orderByOptions`, `directionOptions`, `setOrderBy`, `primarySort`, `take`, `setTake`, `skip`, `setSkip`
- **Facet controls:** `hoist?`, `atomic?`, `variables?`, `facetMode?`, `selectors?`, `selectorClauses?`, `setSelectorClause?`.

#### `IfNode` (`kind: 'if'`)

Represents an implication (`{ if, then, else? }`):

- `id`, `path`, `depth`, `valid`, `remove()`
- `if`: `BuilderNode`
- `then`: `BuilderNode`
- `else?`: `BuilderNode`
- `addElse?()`, `removeElse?()`
- For a preset: `hoist`, `atomic`, `variables`, `facetMode`

### Value rendering and controls

`ValueControl` combines `ValueInputControl` (decided once from `shape`, `kind`, and `options`) with mode switching (`'value' | 'path' | 'bind'`):

| `control.input` | When selected | Companion controls on `ValueControl` |
| --- | --- | --- |
| `'none'` | No operand (`isEmpty`, `notEmpty`, `exists`, `notExists`, or unknown operator) | Render no input. |
| `'text'` | `String` / `Json` / pattern / substring scalar | `text`, `parseText`. |
| `'number'` | `Int` / `Float` / `Decimal` / `BigInt` scalar | `text`, `parseText` (non-finite or blank returns `undefined`). |
| `'date'` | `DateTime` scalar | `text` (ISO dates sliced to `yyyy-mm-dd`), `parseText`. |
| `'boolean'` | `Boolean` scalar without fixed `options` | `booleanOptions` (`'true'` / `'false'` with labels), `parseText` returns real booleans. |
| `'select'` | Scalar/ordered operator with `control.options` (enum or sourced field) | `options: PickOption[]`. |
| `'multiSelect'` | `array` / `dayList` shape with `control.options` | `options: PickOption[]`. |
| `'list'` | `array` / `dayList` shape without fixed `options` | `text` (comma-joined), `parseText` (splits on commas and coerces numbers/booleans). |
| `'range'` | `range` / `dateRange` (`between`, `notBetween`) | `range: { input: 'text' \| 'number' \| 'date', from: RangeEndControl, to: RangeEndControl }`. |
| `'dateValue'` | `before`, `after`, `onOrBefore`, `onOrAfter`, `notBefore`, `notAfter` | `dateForm: { value: 'fixed' \| 'relative', options, set }` plus `dateWindow` when `'relative'`. |
| `'dateWindow'` | `within`, `notWithin` | `dateWindow: DateWindowControl`. |

Pass typed values (`true`, `42`) via `control.set(control.parseText(raw))`, not raw strings.

**`DateWindowControl`** edits relative date expressions (`{ ago: { days: 30 } }`, `{ last: 'month' }`) as three pickers:
- `reference`: `'ago' | 'ahead' | 'this' | 'last' | 'next'`
- `amount`: numeric input (present on rolling `'ago'` / `'ahead'` windows only)
- `unit`: rolling units (`years`..`seconds`) or period units (`year`, `quarter`, `month`, `week`, `isoWeek`, `day`, `hour`, `minute`, `second`)
- `editable`: `false` when the stored `DateExpr` cannot be represented without loss by the three pickers (for example, multi-unit shifts, explicit edges, or bound amounts). Show it read-only with `reset()`.

**`ValueControl` modes:**
- `mode`: `'value' | 'path' | 'bind'`, `setMode`, `modeOptions` (labeled from `CONTROL_LABELS.valueMode`)
- `path?` (in `'path'` mode): `{ value?, set(p), options: PickOption[], scopes: ScopeOption[] }`
- `bind?` (in `'bind'` mode): `{ value?, set(name) }`

### Per-control validity and compilation targets

Each `LeafNode` exposes:
- `field.valid`: whether the lens shows the field at the scope it names, offered by the picker or not (`account.name` where no facet offers it). A path through a list (`orders.total`) is not valid, since only an array rule reads what is in one.
- `value.valid`: whether the current value belongs to the enum or per-path fetched `sourceValues` set.
- `valid`: the lens admits the rule inside the lists around it (`validateRuleInLens`), every target in `targets` runs it (`validateRule`, with the lens root schema), nothing in it breaks `positive`, and `value.valid` is true.

Under `targets`, `value.path.scopes` offers only columns matching the field's type (and same enum type for enums) that every target compiles (`toPrisma` reaches the current row's columns only, so enclosing `$$.` scopes are omitted). An `ArrayNode` offers `filter` and `window` where every target takes a `filter`, or where one refuses the window already authored, and an aggregate's `condition` where every target takes one, or where the rule has one.

### Editing a single sort field (`WindowControl.primarySort`)

For single-field sort pickers inside `ArrayNode.window`, bind `window.primarySort` (`value`, `options`, `set`) and `window.primarySort.direction` (`value`, `options`, `set`, present when a primary sort field is selected):

- Picking a first sort field defaults direction to `'asc'`.
- Changing the primary field preserves the current direction and any hidden tie-breaker columns in `window.orderBy`.
- Promoting an existing tie-breaker to primary removes its duplicate entry from the tail.
- Passing `''` clears the entire `orderBy` array while preserving `skip` and `take`.
- Multi-column sort UIs can bind `window.orderBy`, `window.orderByOptions`, `window.directionOptions`, and `window.setOrderBy` directly.

`PickOption<TValue>` keeps typed choice setters (`GroupNode.operator`, `ValueControl.mode`, `AggregateControl.mode`, `WindowControl.primarySort.direction`) type-safe without casts.

### Scope references inside array rules

Inside an array or aggregate sub-builder, `@inixiative/json-rules` resolves `$.` as the current element, `$$.` as the enclosing array's element, `$$$.` as the scope outside that, up to the root row. Both `field` and `path` support these prefixes:

- `LeafNode.scopes` and `ArrayNode.scopes`: enclosing scopes a `$`-prefixed `field` may name, nearest first, with pre-prefixed option values (such as `'$$.score'`) ready for `field.set`. Absent at the root.
- `ValueControl.path.scopes`: value locations a `path` may name: current row as `$.`, then each enclosing scope outward (relations and lists are excluded; bare root-row paths appear under the outermost scope's prefix). Render `value.path.options` alongside `scopes` so any saved spelling outside the offered groups stays visible until edited.

Validity is judged in situ by enclosing the node in its surrounding array rules (`$$.score` is valid one array deep; `$$$.score` is invalid there). Scope references beyond `path: '$.x'` on `toSql` are `check()`-only; `describe()` reports target compatibility.

## Filtering a collection in hand (`useFilteredCollection`)

For collections already fetched into memory (such as a table page, calendar range, or board), `useFilteredCollection` pairs `useRuleBuilder` with `@inixiative/json-rules`' in-memory `materializeSources` and `check`:

```tsx
import { useMemo } from 'react';
import { useFilteredCollection, type RuleBuilderSource } from '@inixiative/rules-builder';

const documentRows = [
  { id: 'd1', title: 'Launch spec', status: 'published', isPublic: true, score: 85, organizationId: 'o1' },
  { id: 'd2', title: 'Draft notes', status: 'draft', isPublic: false, score: 20, organizationId: 'o1' },
];

function DocumentTable() {
  const source = useMemo<RuleBuilderSource>(
    () => ({
      maps: { db: dbMap },
      mapName: 'db',
      model: 'Document',
      narrowing: { root: { sources: { title: true } } },
    }),
    [],
  );
  const checkOptions = useMemo(() => ({ now: new Date('2026-12-21T00:00:00Z') }), []);

  const { data } = useFilteredCollection({
    source,
    rows: documentRows,
    checkOptions,
    defaultValue: { all: [{ field: 'status', operator: 'equals', value: 'published' }] },
  });

  return <pre>{data.map((d) => d.id).join(', ')}</pre>; // 'd1'
}
```

- **Options (`UseFilteredCollectionOptions<T>`):** accepts every `UseRuleBuilderOptions` field except `sourceValues`, plus:
  - `rows: readonly T[]`: the already-fetched collection to author against and filter.
  - `checkOptions?: CheckOptions`: passed to `check()` and `materializeSources()` (for example, `{ now }` or `{ bindings }`).
  - `caseInsensitive?: boolean` and `fuzzy?: StringMatch['fuzzy']`: per-call string-matching overrides over `engineGlobals`.
- **Return value (`UseFilteredCollection<T>`):** returns every `UseRuleBuilder` field (`value`, `root`, `lens`, `view`, `setCondition`, `validate`, `describe`) plus `data: T[]`, the subset of `rows` for which `check(value, row, checkOptions) === true` using the coercion-stamped rule.
- Sourced fields declared on `source.narrowing` materialize their option sets directly from `rows`.
- Memoize `source`, `rows`, and `checkOptions` at the call site to avoid re-running source materialization and filtering on every render.
- **String matching defaults:** `useFilteredCollection` defaults to `caseInsensitive: true` and `fuzzy: { maxRatio: 0.2, maxDistance: 1 }`. These defaults live in `engineGlobals` (`@inixiative/globals`) under `rulesBuilder.filter.caseInsensitive` and `rulesBuilder.filter.fuzzy`, so an app can configure them globally while per-call `caseInsensitive` and `fuzzy` options still override them.

## Decorations: hoisting, relabeling, presets, and path descriptions

A `Decoration` (`{ facets, models?, labels? }`) reshapes what the builder presents without changing what the lens admits or what the engine evaluates. Every facet emits its real dotted path (including `map:Model` bridges) or canonical condition:

```tsx
import { useRuleBuilder, validateDecoration, type Decoration } from '@inixiative/rules-builder';

const referenceDecoration: Decoration = {
  facets: [
    { path: 'organization.tier', label: 'Org tier' },
    { path: 'organization.name', label: 'Org name' },
  ],
  labels: {
    models: {
      Organization: { label: 'Org' },
      'Document.status': {
        label: 'Status',
        values: { published: { label: 'Published' } },
      },
    },
    paths: {
      'organization.tier': { label: 'Org tier' },
    },
  },
};

function DecoratedDocumentEditor() {
  const { root, view } = useRuleBuilder({ source: documentSource, decoration: referenceDecoration });
  const violations = validateDecoration(view, referenceDecoration);
  return <pre>{JSON.stringify({ kind: root.kind, violations })}</pre>;
}
```

### Facet kinds

A path facet's kind is determined by walking `path` against the narrowed `LensView`:

- **Leaf** (to-one hops ending at a scalar or enum): directly rule-able field emitting `{ field: path }`. Rehydrates with `LeafNode.hoist`.
- **Collection** (crosses a list relation): seeds a top-level `ArrayNode` (or nested `ArrayNode`s when crossing multiple list boundaries, for example on an `Organization` with a `documents` list: `documents.collaborators.user.email`), because `@inixiative/json-rules` cannot apply a scalar operator directly across a list path.
- **Branch** (ends at a to-one relation, such as `organization`): seeds a top-level scoped `GroupNode` whose field picker is scoped to the related model and emits `organization.*` dotted paths (including nested to-one fields and nested list relations). Rehydrates with `GroupNode.hoist`.
- **Preset** (`condition` instead of `path`): a named alias for a complete pre-authored `FacetCondition`. Inserts as an atomic node (`atomic: true`) with no field/operator/value pickers.

**Move, not copy:** A bare top-level path facet with no `where` and no deeper leaf removes its original field from the root picker so the field appears once. Filtered or multi-hop facets leave their origin field available.

### Preset variables

A preset's `condition` (`FacetCondition`) can leave value slots for the author by placing `variable: Variable` (`{ default?, options?, range? }`) in the value-source position of any leaf or aggregate rule (beside `value` / `path` / `bind`, mutually exclusive with them, never nested inside `value`):

```ts
import type { Facet } from '@inixiative/rules-builder';

// Anchored on `Document`: fixed status + tunable score threshold and collaborator window
const publishedHighScorePreset: Facet = {
  label: 'Published high-score document',
  condition: {
    all: [
      { field: 'status', operator: 'equals', value: 'published' },
      { field: 'score', operator: 'greaterThanEquals', variable: { default: 50, range: { min: 0, max: 100 } } },
      {
        field: 'collaborators',
        arrayOperator: 'any',
        condition: {
          all: [{ field: 'revokedAt', dateOperator: 'within', variable: { default: { this: 'year' } } }],
        },
      },
    ],
  },
};
```

- `Variable` specifies only the value domain (`default`, `options`, `range`). Labels come from the slot's field decor and `values`, value shape from the operator, and allowed values from the lens. `default` must be a literal `RuleValue` or `DateExpr`, never a `{ bind }` or `{ path }`. A `{ bind }` in a template is server-filled, not a user slot.
- Templates are normalized via `normalizeGroups` (array/aggregate `condition` and `filter` as groups) so bare and grouped spellings produce one facet ID and recognize each other's saved rules.
- **Insert (`presetSeed`):** fills each slot with `variable.default`; an open slot (`variable: {}`) inserts with no value source so validation blocks until filled.
- **Recognize (`matchFacet`):** accepts any value source at slot positions and requires exact equality everywhere else. Fewest wildcard slots wins, matched presets beat path facets on the same field, and `facetId` erases defaults (so two presets differing only by default collide in `validateDecoration`).
- **Render:** atomic nodes expose `variables: VariableControl[]` (`{ path, field, label, variable, options, value }`), where `value` is the live `ValueControl` or `AggregateControl['value']` already built for that slot. Non-builder consumers can read slots with `variableSlots(template)` and `getNode(normalizeGroups(node), slot.path)`.
- **Validate (`validateDecoration`):** checks that the preset, with its variables left open, is a valid rule the lens admits, verifies each `default` and every `options` entry against the lens and the values the field offers, rejects `selectors` and `typedValue` on presets, and flags two presets on the same body whose slot sets cross ambiguously.

### Collection facets: `where`, `defaultWhere`, and rehydration

Collection facets keep identity separate from traversal defaults:

- **`where`**: fixed, non-editable clauses on the destination model, written before the user's rows. Rehydration matches solely on these clauses, wherever they stand in the rule's `all`. Of several facets that match, the one with the most fixed clauses wins, then one whose own value the rule reads, then the one with the longer `path`. Fixed `where` clauses are hidden from the user-rows group so reopened rules display as the named facet.
- **`defaultWhere`**: one `ArrayOperator` per list boundary crossed along `path`, each `'any'`, `'all'` or `'none'`, and `'any'` by default. Its length must equal the number of list boundaries (`validateDecoration` enforces both). Editable (via `arrayOperator.hidden`), not part of identity, and never matched on rehydration.
- **`kind`**: overrides an untyped column (for example, an EAV string `value` column retyped as `'Int'`) so operators and value controls match the intended type. Of that kind's operators, it offers those the stored column takes too; a `Json` column takes them all.

Outside the minimal `dbMap` above, when a `Document` model also carries a `customFields` EAV list (`{ key: String, system: String, value: String }`) narrowed on in its source, collection facets slice it by `where`:

```ts
import type { Decoration } from '@inixiative/rules-builder';

const eavDecoration: Decoration = {
  facets: [
    {
      path: 'customFields.value',
      label: 'Priority score',
      kind: 'Int',
      where: { field: 'key', operator: 'equals', value: 'priority_score' },
      defaultWhere: ['any'],
    },
  ],
};
```

**No collisions:** `validateDecoration(view, decoration)` checks for unresolvable paths, duplicate IDs, a fixed `where` whose clauses are all among another's on the same target, a `where` or a preset that is no valid rule or that the lens does not admit, a selector it admits no `equals` on, invalid `defaultWhere` operators and lengths, invalid `typedValue` mappings, and dead/invalid keys in `labels.paths` or `labels.models`. A facet whose path does not resolve is not offered.

The fixed `where` is presentational, not a security boundary: enforce row-level security in the lens narrowing's `where`, not in a `Decoration`.

### Splitting one relation into tagged sources

When a `Document.customFields` list holds rows from several integrations discriminated by a `system` column, point multiple collection facets at the same `path` with distinct leading `where` slugs and tags (`label` + `icon`):

```ts
const taggedFacet = (system: string, label: string, icon: string) => ({
  path: 'customFields.value',
  kind: 'Int' as const,
  label,
  icon,
  where: {
    all: [
      { field: 'system', operator: 'equals' as const, value: system },
      { field: 'key', operator: 'equals' as const, value: 'priority_score' },
    ],
  },
});
```

Each slice seeds its own locked leading clause, stays collision-free under `validateDecoration`, and can be adjoined multiple times in one `all` group so each integration slice evaluates independently. See [`test/multiSourceAdjoin.test.ts`](https://github.com/inixiative/rules-builder/blob/main/test/multiSourceAdjoin.test.ts) and [`docs/OPEN_QUESTIONS.md`](https://github.com/inixiative/rules-builder/blob/main/docs/OPEN_QUESTIONS.md) for deferred scope sugar and discovery boundaries.

### Per-model facets, selectors, `typedValue`, and `facetMode`

- **`Decoration.models`**: per-model facets keyed `map:Model` or `Model` (`map:Model` wins), with paths relative to that model. Applied in the `condition` of any array rule over that model, and nowhere else: not at the anchor root, in a `filter`, or in an aggregate.
- **`selectors`** (`FacetSelector[]`: `{ field, label?, anyLabel? }`, for a branch or a path over one list): declared inner rows rendered as dedicated dropdowns. Matched `GroupNode` / `ArrayNode` instances expose `selectors`, hoisted `selectorClauses` (kept out of the user-rows group so toggling `all`/`any` cannot absorb them), and `setSelectorClause(field, value | null)`. A grouped sourced field (`groupBy` axes) pins its options to the partition selected by conjoined sibling selector clauses.
- **`typedValue`** (`FacetTypedValue`: `{ keyBy, types }`, only for a path over one list, ending on it or on a column of its own elements, with selectors): maps a picked selector option's value-type key on `keyBy` (one of the selector field's `groupBy` axes) to the element value column holding that type (for example, `{ keyBy: 'valueType', types: { number: 'valueNumber', date: 'valueDate', json: 'valueJson' } }`). Changing the selector pick migrates user rows on sibling value columns (including dotted `Json` sub-paths) onto the active column as fresh rules while preserving identity clauses and unrelated fields. Unlisted keys, multi-picks, or cleared picks keep the facet path's own value column.
- **`facetMode`**: `{ value: 'faceted' | 'raw', set }` on a facet-governed `GroupNode` or `ArrayNode`, and on an `IfNode` that is a preset. Switching to `'raw'` suspends facet recognition for the current session so identity clauses render as plain editable children. Backed by `__facetId` metadata, which `stripMeta` drops before emitting `value`, so saved rules always reload faceted.

### Describing a field path (`describeFieldPath`)

`describeFieldPath(scope, path, labels?)` walks a path (`account.age`, `account["age"]`) from `scope` via `@inixiative/json-rules`' `walkLensPath`, resolves `DecorationLabels`, and compacts multi-hop label matches right-to-left (leaf-first) into `FieldPathDescription` (`{ hops, spans, jsonSubPath, labels }`), or returns `undefined` if the path is malformed or hidden by the lens:

```ts
import { describeFieldPath, resolve, viewAt, viewRoot } from '@inixiative/rules-builder';

const view = resolve(documentSource);
const root = viewRoot(view);
const info = describeFieldPath(root, 'organization.name', referenceDecoration.labels);
info?.hops.map((h) => h.field); // ['organization', 'name']
info?.spans.map((s) => s.label); // ['Org', undefined]
info?.jsonSubPath; // [] (or tail keys below a Json column)
info?.labels; // ['Org', 'name']

// From a nested scope, hops start at that scope while still matching anchor-rooted `paths`:
describeFieldPath(viewAt(root, 'collaborators'), 'user.email', referenceDecoration.labels);
```

Field decor (`label`, `icon`, and per-value `values`) resolves independently through one precedence order across `describeScopeFields`, `describeFieldPath`, `describeFacets`, and `lensScopeSurface`:

1. `labels.paths[anchorPath]` (exact canonical path from the lens anchor; compacts hops `0..end`)
2. Longest matching model-rooted suffix in `labels.models` (`map:Model.suffix`, then `Model.suffix`; compacts hops `start..end`)
3. Target model in `labels.models` (`map:Target`, then `Target`; relation hops only, 1-hop span)

Only a matched `label` compacts ancestor hops; icon-only or `values`-only entries inherit the label's span. Undecorated hops and spans keep `label: undefined` so callers can humanize only undecorated segments, while `labels` provides the compacted breadcrumb (`span.label ?? span.hops[0].field`, followed by `jsonSubPath`).

### Flat values and arrays (`lensScopeSurface`)

`lensScopeSurface(lensOrNarrowing, { at?, labels? })` (and memoized hook `useLensScopeSurface`) splits a lens scope into:

- `values: LensValueOption[]`: every scalar and enum column reachable through to-one relations turned on by the lens (scalar list columns stay in `values` with `isList: true`; enum options live on `enumValues`; `Json` columns set `acceptsSubPath: true`).
- `arrays: LensArrayOption[]`: every to-many relation encountered along the way, emitted as an array option (`{ path, at, field, label, relation }`) instead of being flattened. Call `lensScopeSurface(lens, { at: array.at, labels })` to inspect the scope inside the array.

## Value expressions and categorizations

Each `@inixiative/json-rules` evaluation primitive has a pure root builder and React hook sharing one option shape (`UseValueExpressionBuilderOptions` / `UseCategorizationBuilderOptions`):

| Option | Type | Description |
| --- | --- | --- |
| `source` | `RuleBuilderSource` | Field maps, optional bridges, anchor `mapName` / `model`, and optional `narrowing`. |
| `sourceValues` | `SourceValues[]` | Optional fetched option sets for sourced fields. |
| `defaultValue` | `ValueExpression` / `Categorization` | Uncontrolled initial value read once at mount (defaults to `''` or `{ cases: [] }`). |
| `onChange` | `(value) => void` | Fires after edits with the cleaned output (`cleanValue` / `cleanCategorization`). |
| `bindings` | `boolean` | Offer `{ bind }` value sources. Defaults to `true`. |
| `shapes` | `readonly ValueEditorShape[]` | Subset of `VALUE_SHAPES` (`'literal'`, `'field'`, `'bind'`, `'aggregate'`, `'if'`, `'list'`) to offer. |
| `expectedKind` | `FieldKind` | Target column kind; stamps `{ value, coerceType }` on string literals when `DateTime` or numeric. |
| `acceptsType` | `(type: ValueType) => boolean` | Validates the root's inferred `ValueType`, exposing `accepted: boolean`. |
| `surfaceOpts` | `SurfaceOptions` | Passed to `describeScopeFields` and embedded condition builders. |
| `maxDepth` | `number` | Maximum nesting depth for embedded condition and value trees. |

### Value expressions (`useValueExpressionBuilder` / `buildValueExpressionRoot`)

Authors `ValueExpression` trees for `@inixiative/json-rules` `evaluateValue`:

- Shapes (`VALUE_SHAPES`): `'literal'` (with `literalKind` and `input?: AggregateControl['value']` covering text, number, boolean, coerced literals, and fixed/relative `DateExpr` dates), `'field'` (`{ path }`), `'bind'` (`{ bind }`, offered when `bindings !== false`), `'aggregate'` (narrowed `AggregateListControl` + labelled `mode` + `field` with `'all rows'` first), `'if'` (condition built by `buildRoot`, `then`/`else` value nodes), and `'list'`.
- Returns `{ value, root, description, setValue }` from `useValueExpressionBuilder` (`description` is `describeValue(value, lens)`; `value` is produced by `cleanValue(tree, lens)`).
- Pure tree helpers: `valueAt(expr, path)`, `setValueAt(expr, path, next)`, `issuePathOf(path, base?)`, `cleanValue(expr, lens)`.

### Categorizations (`useCategorizationBuilder` / `buildCategorizationRoot`)

Authors `Categorization` trees for `@inixiative/json-rules` `categorize`:

- `cases: CategoryNode[]`: ordered `{ if: BuilderNode, then: ValueNode, issues, valid, moveUp?, moveDown?, remove }`, plus `addCase()`.
- `match`: `'first'` or `'all'` (labelled via `CONTROL_LABELS.categorizationMatch`).
- `default?`: optional fallback `ValueNode` with `addDefault?` / `removeDefault?`.
- `type`, `accepted?`, `issues`, `valid` (per-node: walk `cases` and `default` for whole-tree validity), and `description` from `describeCategorization(cat, lens)`.
- Returns `{ value, root, setCategorization }` (`value` cleaned via `cleanCategorization(tree, lens)`). Run previews through your app's own evaluator so preview and production behavior match.

## Permissions, entitlements, and transitions (`@inixiative/rules-builder/permissions`)

This entry point reads `@inixiative/permissions` at runtime (install `@inixiative/permissions` `^1.4.0` to import it; the main entry never imports it). Every permission rule is authored directly against the lenses and validators `@inixiative/permissions` enforces:

### `usePermissionBuilder`, `useActionRuleBuilder`, and `buildActionRoot`

`usePermissionBuilder` owns the `permissions` table of `@inixiative/permissions`' `SchemaMap`, the one object `makeRebacCheck` takes:

```tsx
import { useState } from 'react';
import type { SchemaMap } from '@inixiative/permissions';
import { usePermissionBuilder } from '@inixiative/rules-builder/permissions';

// Reuses `schemaMap` from README.md:
function PermissionSchemaEditor() {
  const [current, setCurrent] = useState<SchemaMap>(schemaMap);
  const pb = usePermissionBuilder({ value: current, onChange: setCurrent });
  const root = pb.actionRoot('db:Document', 'read');
  return <pre>{root?.kind.value ?? 'none'}</pre>;
}
```

- `usePermissionBuilder({ value, onChange, maxDepth? })`: controlled editor over a full `@inixiative/permissions` `SchemaMap` (the one object `makeRebacCheck` takes). Rejects adding rules on supplied maps (`suppliedMapNamesOf`). Returns `value`, `setSchema`, `resources`, `actionsByResource`, `actionsOf`, `addResource`, `removeResource`, `addAction`, `removeAction`, `setAction`, and `actionRoot(resource, action)`.
- `useActionRuleBuilder({ schemaMap, resource, action?, defaultValue?, onChange?, maxDepth? })`: uncontrolled editor for a single `ActionRule` on one resource. Returns `{ value, root, setRule }`.
- `buildActionRoot(rule, { schemaMap, resource, action?, maxDepth?, commit })`: builds an `ActionRuleNode` (`ActionLeafNode | ActionGroupNode`) whose `kind` switches between:
  - `'rule'`: embedded condition builder (`buildRoot`) over `lensesAtRow(schemaMap, resource).rule` with `permissionRuleOptions()` (positive operators only, `rowKey` set to `permissions.idField`, supplied actor maps readable on this row only).
  - `'rel'`: multi-hop relation walk offering hops from `relationHopsFrom` (followed to-one relations and joined bridges, never cycles), plus the target resource's actions.
  - `'list'`: list arm offering declared lists from `declaredListsOf(schemaMap, resource)` and building the item's `condition` under `lensesAtListItem(schemaMap, resource, rel)`.
  - `'delegate'`: delegates to another action on the same resource (never its own action at the root).
  - `'any'`, `'all'`, `'allow'` (`true`), `'deny'` (`false`; reads `null` as `'deny'`).

Every `ActionRuleNode` carries `issues: ValidationIssue[]` populated from a single `validateActionRule(rule, { schemaMap, resource, action })` call, routed to the exact node path that caused the error (negated conditions, bare null checks without `exists` on the row key, self-delegation cycles, undeclared lists, or out-of-lens reads).

Pure helpers exported from `@inixiative/rules-builder/permissions`:
- Tree manipulation: `actionKind`, `isActionGroup`, `childrenOfAction`, `defaultActionRule`, `getActionNode`, `setActionNode`, `addActionChild`, `removeActionNode`
- Schema manipulation: `actionNamesByResource`, `setSchemaAction`, `removeSchemaAction`
- Transitions: `emptyAction` (creates a new `Action` with one blank `{ from, to }` transition edge)

### Entitlement grants (`buildEntitlementGrantRoot`)

Builds a headless `EntitlementGrantNode` over three optional parts:

- `operations`: maps a caller-supplied `OperationTreeNode[]` (compatible with `@inixiative/signet`'s operation tree) using caller callbacks `{ offered, chosen, toggle }` into `OperationChoiceNode[]` with rolled-up `chosen` and `partly` flags.
- `where`: `{ view, held, value?, commit, maxDepth? }`. Builds `added: BuilderNode` via `buildRoot` with `permissionRuleOptions()` (positive rules only; flags bare null checks missing `exists` on `permissions.idField`) beside read-only `held: readonly Condition[]`. Compose the result with `@inixiative/permissions`' `delegatedWhere`.
- `lens`: `{ value?: ModelNarrowing, validate, commit }`. Exposes `validation` from the caller's validator (for example, wrapping `@inixiative/signet`'s `composeGrantLensChain`) and `set`.

### Transitions (`useTransitionBuilder`)

`useTransitionBuilder({ value, onChange, schemaMap, predicateLens?, maxDepth? })` is a controlled editor for a serializable `TransitionMap` (`resource -> action -> { paths: { from, to }[], label? }`). It returns `UseTransitionBuilder`:

- `value` and `setSchema`: current `TransitionMap` and setter (`onChange`).
- `resources`, `actionsOf`, `addResource`, `removeResource`, `addAction`, `removeAction`: manage resources and action names in the map.
- `pathCount`, `addPath`, `removePath`: manage transition edges (`paths`) on an action.
- `predicateRoot(resource, action, i, side)`: builds each `from` / `to` predicate via `buildRoot` over `predicateLens?.(resource)` or `rawView` when omitted.
- `permissionHas`, `enablePermission`, `clearPermission`, `permissionRoot`: manage each side's optional `ActionRule` via `buildActionRoot` against `schemaMap`.
- `mergeOf` / `setMerge`: edit `to.merge` (`'spread'`, `'deepMerge'`, `{ kind: 'append', path }`, `{ kind: 'appendUnique', path }`).

## Pure condition tree helpers

All paths (`RulePath`) address nodes on the builder's normalized shape (`normalizeGroups`) using segments `number | 'if' | 'then' | 'else' | 'condition' | 'filter'`. Every helper is pure and returns a new tree:

- **Classify:** `isGroupNode`, `isArrayNode`, `isAggregateNode`, `isIfNode`
- **Read / write:** `getNode`, `setNode`, `addRule`, `removeNode`
- **Restructure:** `wrapInCompound`, `groupSiblings`, `unwrapCompound`, `switchGroupOperator`
- **Normalize & prune:** `asRoot`, `asGroupRoot`, `normalizeGroups`, `trimEmptyGroups`
- **Editor metadata:** `withIds`, `stripMeta` (strips keys starting with `_`)

## Serialization (`SavedRule`)

`SavedRule<TSource>` pairs a `Condition` with its generic `source` binding (either an inline `RuleBuilderSource` or a registry reference) and captured `sourceValues`:

```ts
import { parseSavedRule, stringifySavedRule, type SavedRule } from '@inixiative/rules-builder';

const saved: SavedRule<{ name: string }> = {
  source: { name: 'documents-v1' },
  rule: { field: 'status', operator: 'equals', value: 'published' },
};

const json = stringifySavedRule(saved);
const restored = parseSavedRule<{ name: string }>(json);
```

`parseSavedRule` parses JSON and throws if the root is not an object, `rule` or `source` is missing, or `sourceValues` is present and not an array.

## Label tables and decoration utilities

Default English display tables exported from both `.` and `./schema`:
- `OPERATOR_LABELS`: default labels for every `Operator`, `DateOperator`, and `ArrayOperator`.
- `AGGREGATE_MODE_LABELS`: `{ sum: 'total', avg: 'average', pick: 'value' }`.
- `CONTROL_LABELS`: default labels for `groupOperator`, `valueMode`, `dateForm`, `dateReference`, `rollingUnit`, `periodUnit`, `sortDirection`, `literal`, and `boolean`.

Decoration utilities exported from both `.` and `./schema`:
- `describeFacets`, `useFacetFields`, `branchFields`, `facetBranchScope`, `facetElementLeaf`
- `modelDecor`, `modelFacets`, `scopedDecoration`
- `matchFacet`, `isPreset`, `selectorsApply`, `facetId`, `scopedFacetId`, `stampFacetIds`
- `leadingWhereCount`, `leadingIdentityCount`, `consumedTopFields`, `whereConditions`, `variableSlots`, `presetSeed`, `writeSelectorClause`
- `validateDecoration`

## Exported types

### Main entry (`@inixiative/rules-builder`)

- **Condition builder:** `AggregateControl`, `ArrayNode`, `BuilderNode`, `DateReference`, `DateWindowControl`, `FacetModeControl`, `FieldControl`, `GroupNode`, `IfNode`, `LeafNode`, `OperatorControl`, `PickOption`, `RangeEndControl`, `ScopeOption`, `TextInput`, `UseFilteredCollection`, `UseFilteredCollectionOptions`, `UseRuleBuilder`, `UseRuleBuilderOptions`, `ValueControl`, `ValueInput`, `ValueInputControl`, `VariableControl`, `WindowControl`
- **Tree paths:** `RulePath`, `RulePathSegment`
- **Serialization:** `SavedRule`
- **Value expressions & categorizations:** `AggregateListControl`, `AggregateValueNode`, `BindValueNode`, `CategorizationBuilderOptions`, `CategorizationNode`, `CategoryNode`, `FieldValueNode`, `IfValueNode`, `ListValueNode`, `LiteralKind`, `LiteralKindControl`, `LiteralValueNode`, `UseCategorizationBuilder`, `UseCategorizationBuilderOptions`, `UseValueExpressionBuilder`, `UseValueExpressionBuilderOptions`, `ValueBuilderOptions`, `ValueEditorShape`, `ValueNode`, `ValuePath`, `ValuePathSegment`, `ValueShapeControl`
- **Schema & decorations (also exported from `@inixiative/rules-builder/schema`):** `BuilderField`, `ControlLabels`, `Decor`, `Decoration`, `DecorationLabels`, `Facet`, `FacetCondition`, `FacetSelector`, `FacetTypedValue`, `FieldDecor`, `FieldPathDescription`, `FieldPathHop`, `FieldPathSpan`, `LensArrayOption`, `LensBuilderSource`, `LensScope`, `LensScopeSurfaceOptions`, `LensValueOption`, `LensView`, `NarrowingLayer`, `ResolveOptions`, `RuleBuilderSource`, `SourceValues`, `SurfaceOptions`, `Variable`, `VariableSlot`, `ViewAt`, `ViewVisit`

### Schema entry (`@inixiative/rules-builder/schema`)

Exports the 28 schema, view, label, and decoration types listed in the final bullet above (`BuilderField` through `ViewVisit`, including `SourceValues` re-exported from `@inixiative/json-rules`).

### Permissions entry (`@inixiative/rules-builder/permissions`)

- **Permissions:** `ActionGroupNode`, `ActionLeafNode`, `ActionPath`, `ActionRule`, `ActionRuleKind`, `ActionRuleNode`, `BuildActionOptions`, `ResourcePermission`, `UseActionRuleBuilder`, `UseActionRuleBuilderOptions`, `UsePermissionBuilder`, `UsePermissionBuilderOptions`
- **Entitlement grants:** `EntitlementGrantNode`, `EntitlementGrantOptions`, `OperationChoiceNode`, `OperationTreeNode`
- **Transitions:** `Action`, `MergeStrategy`, `Side`, `SideKey`, `ToSide`, `Transition`, `TransitionMap`, `UseTransitionBuilder`, `UseTransitionBuilderOptions`
