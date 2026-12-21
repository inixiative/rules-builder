# @inixiative/rules-builder

> One of the [inixiative](https://www.inixiative.com) building blocks. Stop rediscovering what you need to build. See [all the projects](https://github.com/inixiative).

A headless rule builder for [@inixiative/json-rules](https://github.com/inixiative/json-rules). It edits a json-rules `Condition` against a **lens** and offers only what the lens exposes and the json-rules operator catalog defines for each field, so a user can only build a rule the engine can run. The hook renders nothing: you bring your own components or copy the reference renderers.

**Live demo:** [www.inixiative.com/rules-builder](https://www.inixiative.com/rules-builder/) is the lifecycle playground (fieldMaps → bridges → lenses → narrowings → sources → builder → value picker).

## Install

```bash
bun add @inixiative/rules-builder @inixiative/json-rules @inixiative/globals
```

`react`, `@inixiative/json-rules` and `@inixiative/globals` are peer dependencies.

## Quick start

`useRuleBuilder` owns the `Condition` JSON and returns a **descriptor tree**: a
`root` group whose nodes carry the controls (field / operator / value), their
options, and bound actions. You walk the tree and render it however you like.

```tsx
import { useRuleBuilder, type BuilderNode, type GroupNode, type LeafNode } from '@inixiative/rules-builder';

const source = {
  maps: {
    app: {
      models: {
        User: {
          fields: {
            role: { kind: 'enum', type: 'UserRole' },
            age: { kind: 'scalar', type: 'Int' },
          },
        },
      },
      enums: { UserRole: ['admin', 'member', 'guest'] },
    },
  },
  mapName: 'app',
  model: 'User',
};

function RuleEditor() {
  const { root, value } = useRuleBuilder({ source, defaultValue: { all: [] } });
  return <Node node={root} />; // `value` is the clean, serializable Condition
}

function Node({ node }: { node: BuilderNode }) {
  if (node.kind === 'group') return <Group node={node} />;
  if (node.kind === 'array') return <ArrayRule node={node} />;
  return <Leaf node={node as LeafNode} />;
}

function Leaf({ node }: { node: LeafNode }) {
  const { field, operator, value } = node;
  return (
    <div>
      <select value={field.value} onChange={(e) => field.set(e.target.value)}>
        {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <select value={operator.value} onChange={(e) => operator.set(e.target.value)}>
        {operator.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ValueField control={value} />
      <button onClick={node.remove}>✕</button>
    </div>
  );
}
```

### Relations are off until the narrowing turns them on

Since json-rules 3.4 a relation is a field, off by default: a bare `source` offers its
anchor's columns and nothing else. The source's `narrowing` (its first layer) turns
relations on, either along a path (`root.relations`) or wherever a model is visited
(`mapDefaults[map].models[Model].relations`). Model-default turn-ons grow a tree from the
anchor and each spelled path (each model once, at its nearest reach), so a second way to a
model is spelled under `root.relations`:

```ts
const source = {
  maps, mapName: 'app', model: 'User',
  narrowing: { root: { relations: { orders: { relations: { items: {} } } } } },
};
```

The builder offers exactly what the narrowed lens shows on each path (an element scope
reads the visit the lens shows at that relation), and gates, coerces and describes every
rule against the narrowed lens itself (`useRuleBuilder().lens`), never against a projected
surface. `narrowing` may also be a list of parent-less layers, outermost first, each
narrowing the one before. `withAllRelations(source)` turns every relation on in the first
layer, spells the anchor's own at the root, and spells there every path a later layer
spells: the posture of a raw record or a first-layer grant. A view resolves each visit on demand (json-rules `lensVisit`), so nothing
is enumerated; `rawView(source)` is the raw-record view permissions and transitions gate.

A sourced field's fetched options (`sourceValues`) ride the visit at their own path: the
picker offers them there and the node's `valid` holds its value to them. The lens gate does
not know fetched sets, so another path to the same model keeps its declared values.

### Rendering values

`useRuleBuilder` is headless. It does **not** render value inputs, because the
right input depends on the operator's `shape` and the field's `kind`. The
`ValueControl` gives you everything to switch on:

| Signal | Render |
| --- | --- |
| `control.options` present | a `<select>` / chips (enum or **sourced** field) |
| `control.shape === 'array'` | a multi-select (e.g. `in` / `notIn`) |
| `control.shape === 'range'` | two inputs (e.g. `between`) |
| `control.shape === 'none'` | no input (e.g. `isEmpty`) |
| `control.kind === 'Boolean'` | a true/false select; coerce to a boolean |
| `control.kind === 'Int' \| 'Float'` | a number input; coerce with `Number()` |
| `control.kind === 'DateTime'` | a date input |

Coercion matters: store `true`, not `"true"`. The two reference renderers in the
demo, [`RuleTree.tsx`](./examples/RuleTree.tsx) (plain) and
[`RuleTreeShadcn.tsx`](./examples/RuleTreeShadcn.tsx) (shadcn/ui), implement this
matrix in full. They're **copy-paste** (shadcn-style), not exported: drop one in
and adapt it.

### Per-control validity

Each `LeafNode` exposes `valid` (the whole row), and `field.valid` / `value.valid`
pinpoint which control is wrong (field doesn't resolve in the surface; value
falls outside an enum/sourced set) so you can mark the exact input.

`valid` is the engine's own answer: the lens gate (`validateRuleInLens`) and
json-rules `validateRule` on each of the builder's `targets` (default `check`), with
the lens's schema, so a column compare, a window or an aggregate is valid exactly
where the compiler takes it. In path mode, `value.path.scopes` offers only refs of
the field's own type that every target compiles (toPrisma reaches the current
row's columns only), and an aggregate offers `filter` where every target takes a
window. `validate(target)` and `describe()` read the same schema.

## Sourced fields (data-backed options)

A narrowing can declare `sources`: a field whose option set is the DISTINCT
values of its own column (after an eligibility `where`). json-rules compiles and
materializes them; your app runs the queries and hands the results back:

```ts
import { materializeSourceQuery, toSourceQueries } from '@inixiative/json-rules';
import { composeNarrowed, useRuleBuilder } from '@inixiative/rules-builder';

const lens = composeNarrowed(source);
const sourceValues = await Promise.all(
  toSourceQueries(lens, { now }).map(async (q) =>
    materializeSourceQuery(q, await runPrisma(q.prisma), { lens, now }),
  ),
);
useRuleBuilder({ source, sourceValues }); // sourced fields now render as selects
```

Over a collection already in hand (the lens's anchor rows), json-rules
`materializeSources(lens, rows, { now })` is the in-memory executor.

## Filtering a collection in hand

For collections fetched whole (a calendar range, a Kanban board), where the
server owns scope and the narrowing is display-only, `useFilteredCollection`
composes the builder with the in-memory half of the rules duality. The builder
owns the one `Condition`; sourced fields' options materialize from the rows
themselves (a plain column becomes a pseudo-enum picker of the values that
occur in the rows); `data` is the rows passing the emitted rule via `check()`:

```ts
import { useFilteredCollection } from '@inixiative/rules-builder';

const { data, root, value, setCondition } = useFilteredCollection({
  source: { maps, mapName, model, narrowing: { root: { sources: { rewardType: true } } } },
  rows, // the fetched collection
});
```

Emitted rules are coercion-stamped from the lens, so widget-authored values
(date strings, stringified numbers) match wire-format rows. `source`, `rows`,
and `checkOptions` must be referentially stable: memoize them at the call site.

String matching defaults to case-insensitive with fuzzy matching
(`{ maxRatio: 0.2, maxDistance: 1 }`). The defaults live in
`engineGlobals` (`@inixiative/globals`) as `rulesBuilder.filter.caseInsensitive` and
`rulesBuilder.filter.fuzzy`, so an app sets them once. A call's own
`caseInsensitive` / `fuzzy` options still win.

## Array (list/relation) rules

A list or relation field builds an `ArrayNode`, a predicate / count / presence
over its elements:

- **presence**: `empty` / `notEmpty`
- **count**: `atLeast` / `atMost` / `exactly` (+ a numeric `count`)
- **predicate**: `all` / `any` / `none` (+ a `condition` sub-builder)

`node.condition` and `node.filter` are nested `GroupNode`s scoped to the **related
model's** surface; author them exactly like the top-level tree.

### Scope references

Inside an element sub-builder a rule can reach back out: json-rules resolves `$.` as
the current element, `$$.` as the element of the enclosing array, `$$$.` the one
outside that, up to the root row. This works on `path` (compare against an ancestor's value)
and on `field` (rule on an ancestor's column from inside the element). The
descriptor exposes what is reachable so a renderer never spells a prefix:

- `LeafNode.scopes` / `ArrayNode.scopes`: the enclosing scopes a prefixed `field`
  may name, nearest first; each carries its `prefix`, the model's label, and
  pickable `options` whose values are already prefixed (`'$$.creditLimit'`) for
  `field.set`. Absent at the root.
- `value.path.scopes` (path mode): the value locations a `path` may name: the
  current row as `$.`, then each enclosing scope. Relations and lists are not
  offered. A bare path is a root-row column (json-rules 3.4), the outermost scope,
  offered under its prefix. Render `value.path.options` beside those groups to show a saved
  spelling that does not occur in any group. The rule stays unchanged until the user edits it.

Validity is judged in situ: a leaf's `valid` gates the node wrapped in the array rules
it sits under, so `$$.creditLimit` is valid one array deep and `$$$.creditLimit` is not.
Scope refs are check()-only beyond `path: '$.x'` on `toSql`; `describe()` reports it.

## Decoration: hoisting, relabeling & aliasing

By default the root selector offers only the anchor model's own fields; to reach
anything else you traverse relations. A **`Decoration`** pre-traverses for you: it
moves chosen lens locations *up* to the root selector as named **facets** and
relabels them. It is purely presentational: the lens stays the source of truth,
and every facet emits its real dotted path (bridges included) as the rule's
`field`, so nothing the engine runs changes.

```ts
import { useRuleBuilder, type Decoration } from '@inixiative/rules-builder';

const decoration: Decoration = {
  // any path from the anchor, additive to the anchor's own fields.
  // crosses `map:Model` bridge segments — reach other sources at the root.
  facets: [
    { path: 'salesforce:Contact.arr', label: 'Annual Revenue', icon: '💰' },
    { path: 'account.industry', label: 'Industry' },
  ],
  // relabel model-rooted (`models`: 0, 1, or N hops from any model, reusable across lenses)
  // or anchor-rooted (`paths`: exact path from this lens's anchor, wins over `models`).
  // Value labels live on the entry (`values`).
  labels: {
    models: {
      Account: { label: 'Company' },
      'User.tier': { values: { gold: { label: 'Gold tier' } } },
    },
    paths: {
      'account.industry': { label: 'Industry' },
    },
  },
};

useRuleBuilder({ source, decoration }); // facets now appear in the root selector
```

The facet kind is decided by the path's shape against the lens (a path may
traverse any number of to-one relations/bridges first, so `account.contracts.amount`
is fine):

- **Leaf** (ends at a scalar/enum) → a directly rule-able field; emits `{ field: path }`.
- **Collection** (a list relation crossed) → a top-level **array node**. json-rules
  can't evaluate a scalar operator over a list path (it silently mis-matches), so a
  list-crossing facet *must* seed a node, not a flat field.
- **Branch** (ends at a to-one relation, e.g. `account`) → a top-level **scoped
  group**. Its field picker is scoped to the related model and emits `account.*`
  dotted paths; a saved `account.*` group rehydrates as the named branch. Its
  `hoist` lives on the `GroupNode`. The scoped picker reaches
  **nested** to-one fields (`account.owner.email`) and offers list relations
  (`account.contracts`) as nested array nodes.

A facet can instead be a **preset** (`condition` in place of `path`): a named alias
for a *complete* pre-authored `Condition` (`{ label: 'Mature', condition: {…} }`).
Selecting it drops the whole condition in as one **atomic** node (`GroupNode.atomic`
/ `LeafNode.atomic` / `ArrayNode.atomic`) with no field/operator/value pickers; it
*is* a rule. A saved node equal to the condition collapses back to the name.
`validateDecoration` checks the preset is a valid rule against the lens.

### Variables: a preset the user can still tune

A preset may leave **value slots** to the author. A leaf (or an aggregate rule) in
the template carries `variable` in its value-source position, beside `value` /
`path` / `bind`, mutually exclusive with them, never nested inside `value` (a real
value can be any JSON, so a marker inside it is indistinguishable from data):

```ts
{
  label: 'Rewards Redeemed',
  condition: {
    field: 'rewards',
    aggregate: { mode: 'sum', field: 'amount' },
    operator: 'greaterThanEquals',
    variable: {},                                        // threshold: OPEN — inserts with no value, the save gate blocks until filled
    condition: { all: [
      { field: 'createdAt', dateOperator: 'within', variable: { default: { this: 'year' } } },  // window: tunable, defaulted
      { field: 'status', operator: 'notEquals', value: 'rejected' },                            // identity — locked
    ] },
  },
}
```

`Variable` is the **value domain only**: `{ default?, options?, range? }`. The
control's label is the slot's field decor, option prose is the field's `values`, the value
shape comes from the operator, the allowed set from the lens. A default is a literal
`RuleValue` / `DateExpr`, never a `bind` or `path`. `{ bind }` in a template is *not*
a slot: the server fills it, the user never sees it.

`Facet.condition` is a `FacetCondition`: a `Condition` whose rules may carry
`variable`. A plain `Condition` is one, and a template with slots needs no cast.
Templates are read on the **builder's own shape** (`normalizeGroups`: every
array/aggregate `condition` and `filter` as a group, the shape the sub-builder
round-trips), so a bare `condition: { field … }` and `condition: { all: [ { field … } ] }`
are one facet, one id, and both recognize the rules the other spelling saved.

- **Insert**: `presetSeed(facet)`: each slot takes its default; an open slot inserts
  with no value source at all (the state a freshly added leaf has).
- **Recognize**: `matchFacet` compares the template with each slot taking the node's
  own value source (`value`/`path`/`bind`, or still open) to the node: any value at a
  slot, exact equality everywhere else. Fewest wildcard slots wins, so a fixed
  `tier = gold` preset beats a variable `tier = ?` on a `gold` rule regardless of
  facet order, and a matched preset beats any path facet on the same field. `facetId`
  erases the default (like `defaultWhere`, it is editable, not identity), so two
  presets differing only by default are one id: a validation violation, not two
  cards. A `variable` key *inside* a rule's `value` is Json data, never a slot.
- **Render**: the atomic node exposes `variables: VariableControl[]`, one per slot:
  `{ path, field, label, variable, options, value }` where `value` is the leaf's own
  `ValueControl` (or the aggregate threshold control) already built for that
  position; `options` are labeled by whatever that control already calls the value.
  Everything else on the card is inert. Zero variables is the plain atomic case.
  `variableSlots(template)` lists the slots for non-builder consumers. Paths address
  the builder's shape, so read a saved rule as `getNode(normalizeGroups(node), slot.path)`.
- **Validate**: the seed must be a valid rule against the lens; every `options`
  entry must be admitted in its slot (the lens is asked directly); `selectors` on a
  preset is a violation (a preset's editable slots are its variables); two presets
  over one body whose slot sets cross (neither contains the other) are ambiguous, since a
  saved rule would match both at equal rank.

Aggregate rules are never *path* facets (no `arrayOperator` for the whereless-prefix
heuristic) but can be presets. The first consumer above is one.

### Two `where`s

A collection facet carries two things, kept distinct because only one is identity:

- **`where`**: **fixed, non-editable**, the facet's identity. It sits on the model
  its fields reference (the **destination** the path travels to) as the leading
  condition(s), and is the *only* thing rehydration matches on.
- **`defaultWhere`**: the **array-traversal layer**: one `ArrayOperator` per array
  boundary the path crosses to reach that model, each defaulting to `any` (the
  "contains" semantic). Its length must equal the path's array-traversal count;
  `validateDecoration` enforces it. Editable defaults, not identity, never matched.

```ts
const decoration: Decoration = {
  facets: [
    // "NPS" = customFields where key='nps', reasoning over `value` as a number.
    { path: 'customFields.value', label: 'NPS', kind: 'Int',
      where: { field: 'key', operator: 'equals', value: 'nps' } },
    // NPS across a user's orders — two boundaries (`orders`, `customFields`).
    { path: 'orders.customFields.value', label: 'NPS across orders', kind: 'Int',
      where: { field: 'key', operator: 'equals', value: 'nps' }, defaultWhere: ['any', 'any'] },
    { path: 'orders', label: 'Orders' }, // whole collection
  ],
};
```

Selecting "NPS" seeds `customFields any ( key='nps' AND value … )`; `any(key=nps AND value…)`
is exactly "the NPS element matches." The multi-boundary one seeds
`orders any ( customFields any ( key='nps' AND value … ) )`: both boundary operators
come from `defaultWhere`, and the `where` lands on `CustomField`, whose fields it
references. Every traversal operator is **editable but hidden**
(`arrayOperator.hidden` on each array node); `kind` retypes an untyped
EAV `value` column so its operators are right.

**Move, not copy.** A facet that consumes a top-level field *wholesale* (a bare
relation, no `where`, no deeper leaf) is removed from the root selector, so a thing
lives in one place. `where`/deep facets leave their origin.

**Rehydration.** A saved rule is a raw path/array node with no trace of the alias.
The builder recognizes it via `matchFacet` (a leaf by `field`, a collection when
its condition block **contains the facet's fixed `where`**, in any order, the most
specific facet winning) and **collapses it back** to the named entry: a leaf gets a `hoist` badge; a collection gets
`hoist` + `arrayOperator.hidden`, with the element surface retyped by `kind`. The
fixed `where` sits outside the collection's user-rows group, so the rows a renderer
shows never include it. So a reopened "NPS" reads as "NPS."

**No collisions.** Because rehydration matches on the fixed `where`, the facet set
must be collision-free. `validateDecoration(view, decoration)` returns violations
(empty = valid): unresolvable paths, duplicate ids, and (the key guarantee) two
facets on the same target whose fixed `where`s aren't prefix-free (a rule under the
specific one would also match the general one). Validate at construction.

`describeFacets` is the pure function behind hoisting; `Decoration.labels` feeds
`describeScopeFields`, `describeFieldPath`, and `lensScopeSurface` directly without
flattening; `consumedTopFields` is the move-not-copy set;
`matchFacet` / `facetElementLeaf` drive rehydration. Absent
`decoration`, behavior is unchanged.

**Nesting.** Fully recursive. A collection path crossing several lists
(`orders.items.sku`) seeds **nested array nodes** (`orders any (items any (sku …))`);
a flat two-list path would silently mis-evaluate. A branch's scoped picker
descends nested to-one relations (`account.owner.email`) and surfaces lists as
nested array nodes. The fixed `where` is presentation, not security: the lens
gate doesn't enforce it.

### Splitting one relation into tagged sources

A single physical relation often carries rows from several integrations, for example a shared
EAV/enrichment table (`customFields`, `enrichments`) discriminated by a `system` /
`source` slug: "here are Salesforce's custom fields, here are Gong's." Because a
facet is just a `where`-slice of a relation, this needs **no new primitive**. Point
several facets at the *same* path, each leading its `where` with a different slug,
and give each its own tag (`label` + `icon`):

```ts
const source = (system: string, label: string, icon: string) => ({
  path: 'customFields.value', kind: 'Int', label, icon,
  where: { all: [
    { field: 'system', operator: 'equals', value: system },
    { field: 'key', operator: 'equals', value: 'nps' },
  ] },
});
const decoration: Decoration = {
  facets: [source('a', 'System A', '🔵'), source('b', 'System B', '🟢'), source('c', 'System C', '🟠')],
};
```

Each source seeds its slug as a leading, locked condition, so it evaluates only on
its own integration's rows and rehydrates back to its own name. And since each is a
slice of the *same* relation, **the relation can be adjoined N times in one rule**,
one slice per source, each traversed independently:

```
{ all: [
    customFields any (system='a' AND key='nps' AND value … ),   // System A
    customFields any (system='b' AND key='nps' AND value … ),   // System B
    customFields any (system='c' AND key='nps' AND value … ),   // System C
] }
```

The slices are collision-free (`validateDecoration` enforces prefix-free `where`s),
compose for free, and each stays independently tagged. See
[`test/multiSourceAdjoin.test.ts`](./test/multiSourceAdjoin.test.ts). What's *not*
provided yet is ergonomic sugar: declaring `system='a'` once as a named scope and
grouping the picker into "System A/B/C" sections; that deferred `scope` concept and
its limits (sources carry a `where` filter but no provenance, so auto-*discovery* of
the sources is a separate problem) are in [docs/OPEN_QUESTIONS.md](./docs/OPEN_QUESTIONS.md).

### Per-model facets, selectors and the raw toggle

- **`models`**: facets keyed `map:Model` or `Model` (`map:Model` wins), with paths
  relative to that model. They apply wherever an array `condition` surface for that
  model is built, so each facet is one hop at its level. They never apply at the anchor
  root, in `filter` subtrees or in aggregate windows.
- **`selectors`** (path facets only): declared inner rows, `{ field, label?, anyLabel? }`,
  that a renderer draws as dedicated dropdowns ("Field: [Any ▾]") instead of hardcoding
  paths. A matched `GroupNode` / `ArrayNode` carries `selectors`, the canonical
  `selectorClauses` (lifted out of the rows so the rows toggle cannot absorb them), and
  `setSelectorClause(field, value | null)`, which writes the clause after the fixed
  `where`. A grouped sourced field (`groupBy` axes) pins its options to the partition
  that conjoined sibling clauses on its axes select.
- **`typedValue`** on a single-hop collection facet (`FacetTypedValue`: `{ keyBy, types }`):
  maps a picked selector option's value-type key on `keyBy` (one of the selector field's
  `groupBy` axes) to the element value field holding values of that type. No pick, a
  multi-pick, or an unlisted key keeps the facet path's own value field. For an EAV row
  with one column per type (`value`, `valueNumber`, `valueDate`, `valueJson`),
  `{ keyBy: 'valueType', types: { number: 'valueNumber', date: 'valueDate', json: 'valueJson' } }`
  makes picking a number option write `valueNumber`. Changing the pick through
  `setSelectorClause` or a hoisted `selectorClauses` node moves user rows on other value
  fields in the family (including dotted Json sub-paths) onto the active value field as
  fresh rules while keeping identity clauses and unrelated fields intact, new rows seed on
  the active value field, and whereless facet rehydration recognizes any value field in the
  family. `validateDecoration` rejects `'typedValue'` on non-collection, multi-hop,
  dotted-leaf, preset, or selector-less facets, and any mapped value field the elements
  don't have.
- **`facetMode`**: on a node a facet governs, `{ value: 'faceted' | 'raw', set }`. `raw`
  suspends recognition for the session: the hoist and lock drop and the identity rows
  render as plain editable children. It is backed by `__facetId` meta, which is stripped
  before `value` emits, so a saved rule always reloads faceted.

### Describing a field path

`describeFieldPath(scope, path, labels?)` walks a dotted path from `scope` through
json-rules' `walkLensPath`, resolves decor from `DecorationLabels`, and compacts multi-hop
matches right-to-left (leaf-first) into `spans` and `labels` — for showing a saved rule's
or template's fields outside the builder (a segment sentence, an email preview, a column
header, a breadcrumb). The path may cross any relation the lens turns on (to-one, list,
or bridge) and may end at a relation or continue below a `Json` column (keeping the tail
in `jsonSubPath`). It returns `undefined` where the path is malformed or the lens doesn't
show it.

```ts
import { createView, describeFieldPath, viewAt, viewRoot } from '@inixiative/rules-builder';

const root = viewRoot(createView(lens));
// With paths['data.submission'] = 'Submission', models['BrandMission'] = 'Mission',
// models['BrandMission.missionName'] = 'Mission name':
const description = describeFieldPath(root, 'data.submission.brandMission.missionName', decoration.labels);
// description.hops        → [data, submission, brandMission, missionName]
// description.spans       → [[data, submission] → 'Submission', [brandMission] → 'Mission', [missionName] → 'Mission name']
// description.labels      → ['Submission', 'Mission', 'Mission name']
// description.jsonSubPath → []

// A 2-hop model suffix (`models['Order.account.name'] = 'Billed account'`) compacts hops 1..2:
describeFieldPath(root, 'orders.account.name', decoration.labels)?.labels;
// ['Purchases', 'Billed account']

// From a nested scope, hops and spans start at that scope while still matching anchor-rooted `paths`:
describeFieldPath(viewAt(root, 'orders'), 'account.name', decoration.labels)?.labels;
// ['Billed account']

// Json sub-paths stop at the column and carry the tail:
describeFieldPath(root, 'meta.plan', decoration.labels);
// { hops: [meta], spans: [[meta] → 'Metadata'], jsonSubPath: ['plan'], labels: ['Metadata', 'plan'] }
```

Field decor (`label`, `icon`, and per-value `values`) resolves independently through one
precedence order everywhere (`describeScopeFields`, `describeFacets`, `lensScopeSurface`,
and `describeFieldPath`, where each `FieldPathHop` / `FieldPathSpan` carries `label` and `icon`):
1. `labels.paths[anchorPath]` (exact position from the lens anchor, compacts hops `0..end`)
2. Longest matching model-rooted suffix in `labels.models` (`map:Model.suffix`, then `Model.suffix`, compacts the matched hops `start..end`)
3. Target model in `labels.models` (`map:Target`, then `Target`, relation hops only, 1-hop span)

Span compaction runs right-to-left (preferring matches touching the leaf), and only a
matched `label` compacts hops — an icon-only or values-only override inherits the label's
span without compacting ancestors. On each `FieldPathHop` / `FieldPathSpan`, `label` is
`undefined` when undecorated (so a caller can humanize only undecorated hops), while
`labels` gives the compacted breadcrumb (`span.label ?? span.hops[0].field`, followed by
`jsonSubPath`). Note that an interior hop's own `hop.label` may differ from its span's
label when a longer leaf-first match compacts across it. `validateDecoration` checks
`labels.paths` against the lens and `labels.models` field chains against the lens's maps.
Facet inline `label`s stay local to the facet (`matchFacet`).

## Computation and evaluation

One editor per json-rules primitive, nested wherever json-rules' grammar nests them. Each is a
pure root builder taking one `commit` (so they compose) with a thin hook over it.

- **Conditions** (`check`): `useRuleBuilder` / `buildRoot`, as above. Nodes cover groups, field
  leaves, array and aggregate rules (modes from json-rules' `AGGREGATE_MODES`, the window
  `orderBy` / `take` / `skip` on `ArrayNode.window`), implications (`IfNode`, `{ if, then, else? }`)
  and literals. `positive: true` (in `useRuleBuilder` and `SurfaceOptions`) offers only operators
  that cannot hold on a missing value, and marks a negated rule, an array rule or an implication
  invalid.
  An aggregate rule's control asks json-rules what its mode takes: the modes every target runs,
  the columns the mode reads (a scalar list is read without one), and its operators; its `value`
  is a leaf's value control, typed as json-rules types the aggregate. A `pick` is the values the
  window picks (`check()` only): one value (`take: 1`) compares as its column does, a list takes
  `contains` / `notContains` of one member. With `positive`, `rowKey` (json-rules 4.6) makes a
  null check valid beside an `exists` on its row's key.
- **Value expressions** (`evaluateValue`): `useValueExpressionBuilder({ source, defaultValue?,
  onChange?, bindings?, shapes?, expectedKind?, acceptsType? })` / `buildValueExpressionRoot`. A
  node per value: a literal (stamped `{ value, coerceType }` from `expectedKind` when the target is
  a date or a number), a source (`value | path | bind`), an aggregate, an `if` whose condition is
  the condition builder, a list. Types from `inferValueType`, issues from `describeValue`.
  `cleanValue` is what the editor emits.
- **Categorizations** (`categorize`): `useCategorizationBuilder` / `buildCategorizationRoot`:
  ordered cases (a condition root and a value root each; add, remove, reorder), `match`, and
  `default`, with `describeCategorization`'s type and issues placed on the case they name. A
  preview runs the caller's evaluator, so it never disagrees with production.
- **Entitlement grants** (from `@inixiative/rules-builder/permissions`):
  `buildEntitlementGrantRoot({ operations?, where?, lens? })`, each part optional. Operations over the caller's operation tree (signet's nodes pass as they are; what is
  offered, chosen and how a toggle changes picks stay the caller's); the conditions the grant adds,
  a positive condition builder over the caller's where lens, with the held conditions read-only
  beside it (the caller composes them with permissions' `delegatedWhere`); and the grant's one
  narrowing, checked by the caller's validator (Kingdom's wraps signet's `composeGrantLensChain`).

## Permissions and transitions

`@inixiative/rules-builder/permissions` holds the permission, entitlement grant and transition builders. They read
`@inixiative/permissions` at runtime, so install it to use this entry (the main entry never
imports it). Every rule is authored in the lens permissions judges it in, so the builder offers
what `validateSchemaMap` accepts and nothing else.

```ts
import { usePermissionBuilder } from '@inixiative/rules-builder/permissions';

const pb = usePermissionBuilder({ value: schemaMap, onChange: setSchemaMap }); // the SchemaMap makeRebacCheck takes
const root = pb.actionRoot('db:User', 'read');
```

- `usePermissionBuilder({ value, onChange, maxDepth? })` owns the rules (`permissions`) of
  permissions' `SchemaMap`, the one object `makeRebacCheck` takes: `value` is the schema map, and each
  edit hands back the map with its rules changed. A resource is `map:Model`. It returns the resource and action lists, add/remove/set actions, and
  `actionRoot(resource, action)`: an `ActionRuleNode` tree whose `kind` control switches between:
  - `rule`: an embedded condition builder in the rule lens (`lensesAtRow(schemaMap, resource).rule`);
    the map's supplied rows (`actor:User.id`) are read from this row only;
  - `rel`: a walk of hops from `relationHopsFrom` (followed to-one relations and bridges, never
    back to a model passed), then an action of the resource it lands on;
  - `list`: any item of a list from `declaredListsOf`, its condition built at the item in what the
    list's `down` paths load (`lensesAtListItem`);
  - `delegate` (the resource's other actions), `any`, `all`, `allow`, `deny`.

  Each node carries permissions' `issues` at its path, from the one call that answers what a
  check refuses (`validateActionRule`): its shape, a delegation back to itself, and reads outside
  its lens.
- `useActionRuleBuilder({ schemaMap, resource, action?, defaultValue?, onChange?, maxDepth? })`
  edits one `ActionRule` on a resource.
- `useTransitionBuilder({ value, onChange, schemaMap, predicateLens?, maxDepth? })` owns an
  `@inixiative/transitions` `TransitionMap` (resource, then action, then `{ paths: { from, to }[] }`).
  `predicateRoot(resource, action, i, side)` is each side's condition builder, over
  `predicateLens(resource)` (the lens `validateTransition({ lens })` judges it in) or the raw
  record; `permissionRoot` is the side's optional `ActionRule`, in permissions' lens; and
  `mergeOf` / `setMerge` the `to.merge` strategy (`spread`, `deepMerge`, `append`,
  `appendUnique`).

The pure helpers (`buildActionRoot`, `getActionNode` / `setActionNode` / `addActionChild` /
`removeActionNode`, `setSchemaAction` / `removeSchemaAction`, `emptyAction`) are exported from the
same entry. [`examples/ActionRuleTree.tsx`](./examples/ActionRuleTree.tsx) is the reference renderer.

## Editing a single sort field

For a one-field picker, use `node.window?.primarySort`. Bind its `value`, `options`
and `set` directly. Render `primarySort.direction` with the same three properties when
present. Rebuild the descriptors after each edit, as with other controls.

The first field starts ascending. Changing it keeps the primary direction and the
other tie breakers. Promoting a tie breaker removes its old position. Passing
`''` clears the whole order and keeps skip and take. A multi-column editor can
use `window.orderBy` and `window.setOrderBy` directly.

`PickOption<T>` carries the allowed values into a typed picker. Group operators,
value modes, aggregate modes and directions can pass their setters straight through.

## Serialization

A rule loses meaning without its binding. `SavedRule` packages the rule with a
`source` reference and the captured `sourceValues`:

```ts
import { parseSavedRule, stringifySavedRule, type SavedRule } from '@inixiative/rules-builder';

const json = stringifySavedRule({ source: ref, rule, sourceValues });
const back = parseSavedRule(json); // validated; throws on malformed input
```

`source` is generic: a self-contained app stores a `RuleBuilderSource`; an app
with a registry stores its own by-name reference.

## API

- `useRuleBuilder(opts)` → `{ value, root, lens, view, setCondition, validate, describe }`: `lens` is the narrowed lens (the gate), `view` what the builder reads
- `useFilteredCollection({ ...opts, rows, checkOptions? })` → the same surface plus `data` (rows passing the current rule)
- `buildRoot(condition, view, fields, maxDepth, commit)`: the pure tree builder behind the hook
- `resolve(source, { sourceValues })` → `LensView`: the narrowed lens (`view.lens`, the gate) and `view.visit(at)`, the fields the lens shows at a dotted path from the anchor (`'User'`, `'User.orders'`)
- `createView(lensOrNarrowing, { sourceValues })`: the same over a lens in hand. `rawView(source)`: a raw record, every relation on (a transition predicate with no lens)
- `composeNarrowed(source)`: the source's narrowed lens. `withAllRelations(source)`: every relation turned on in its first layer
- `builderSource(lens, { sourceValues })`: a lens in hand as a serializable source (its model-keyed surface plus one layer spelling, path by path, exactly what the lens shows; no clamp, no bridge). This is what a server ships a builder
- `describeScopeFields(viewAt(viewRoot(view), path), { labels, operatorLabels, controlLabels, targets })`: the selectable fields + operator sets at one scope, with `DecorationLabels` (`paths` → longest model-rooted suffix in `models` → target model in `models`) applied directly
- `describeFieldPath(scope, path, labels?)`: resolves a dotted path from `scope` via `walkLensPath` into `{ hops, spans, jsonSubPath, labels }` with right-to-left leaf-first span compaction, `undefined` where the lens doesn't show it (see [Describing a field path](#describing-a-field-path))
- `lensScopeSurface` / `useLensScopeSurface`: one scope's `{ values, loops }` (each value a `LensValueOption`, the field/path picker atom): leaves flattened through the to-one relations the lens turns on (the lens decides how deep), to-many relations emitted as loop portals instead of being walked; a loop's own scope is `{ at: loop.at }`
- `parseSavedRule` / `stringifySavedRule`: validated rule serialization
- Tree edits, pure and path-addressed (`RulePath` segments: child index, `if` / `then` / `else`, `condition`, `filter`): `getNode`, `setNode`, `addRule`, `removeNode`, `wrapInCompound`, `groupSiblings`, `unwrapCompound`, `normalizeGroups`, `asGroupRoot`; editor metadata & explicit pruning: `withIds`, `stripMeta`, `trimEmptyGroups`, `switchGroupOperator`. Empty groups are emitted as authored rather than trimmed silently; renderers can warn from `GroupNode.warnWhenEmpty` (`true` for authored empty groups where `operator.value === 'all'` evaluates to `true` and `'any'` to `false`, `false` otherwise) and offer explicit cleanup via `trimEmptyGroups`.
- `usePermissionBuilder`, `useActionRuleBuilder`, `useTransitionBuilder` (from `@inixiative/rules-builder/permissions`): see [Permissions and transitions](#permissions-and-transitions)

See [PLAN.md](./PLAN.md) for the architecture.

## Related

- [@inixiative/json-rules](https://github.com/inixiative/json-rules): the rule engine
- [@inixiative/conditional-form](https://github.com/inixiative/conditional-form): forms rendered from rules
