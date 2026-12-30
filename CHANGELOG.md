# Changelog

## 0.43.0

- **Standardize `lensScopeSurface` on `values` and `arrays`:** rename `LensLoopOption` → `LensArrayOption`, `LensScope.loops` → `LensScope.arrays`, and `LensValueOption.values` → `LensValueOption.enumValues` (matching `BuilderField.enumValues` and removing the `scope.values[i].values` collision). Scalar list columns stay in `values` (`isList: true`); `arrays` holds to-many relations.

## 0.42.7

- **A to-one relation whose key has a source is offered without a facet,** as that key, under the relation's name: with `badge: { sources: { id: { label: 'name' } } }`, a rule's picker has "badge", writes `badge.id equals b1`, and its value is picked from the badges' names. No picker offered a to-one relation, so a list whose rows only point at one (`memberships.badge`) opened on an empty picker until a facet named it. It comes after the scope's own fields, once the source's values are fetched; a new rule starts on it where the scope has no column of its own. A facet for the key or for the relation is offered in its place. A relation with no source is offered as before, by a facet.

## 0.42.6

- **A builder whose `targets` include `toSql` no longer offers a rule on a related list** (`orders not empty`). SQL reads a list column but never a relation's rows, so `toSql` always threw on one. json-rules 4.16.2 says so in `validateRule`, and runs more operators on list columns, which the builder would have offered on relations too. A saved one still shows, invalid, and a preset over one is still offered.
- **A saved array rule shows its operator where its list offers none,** also under `positive`. The select was blank.

## 0.42.5

`src/schema/surface.ts` (682 lines) is now a folder of small files. Exports are unchanged. Splitting it showed these bugs, all fixed:

Showed a valid saved rule as one on an unknown field, with no operators and a text input:

- **A rule on a related row's column that no facet offers** (`account.age`), or on a key below its `Json` column (`account.meta.color`).
- **A rule that names its path in brackets** (`account["age"]`, `["account"].age`, `meta["a.b"]`). Editing a key keeps its brackets. A value over a list named so had no columns to pick, and a preset that names a column or a list so was not checked against the values fetched for it.
- **An array rule on a list named either way.** Its operators were missing, and in brackets its condition too.

Showed another field's name:

- **A rule, an aggregate, a sort or a value on a column its picker does not offer.** A select showed its first option. The column is now one of `options`, and the mode a value reads it by is one of `mode.options`.

Offered the wrong things, or nothing:

- **An array rule on a to-one relation, or on a path through another list, showed a condition and a window,** and a value over one offered columns, though json-rules refuses both.
- **An aggregate over a single related row was marked valid,** though `check()` throws on it.
- **A list of plain values had no operators.** It now has `empty` and `notEmpty`.
- **`positive` offered lists, and a new rule could start on one,** though it refuses every array rule.
- **One value under two partitions had one label for both.** Each option now has its own partition's.
- **A clause that names a partition's column in brackets** did not cut the options.
- **A facet path that ends on a dot (`account.orders.`)** was offered, and `validateDecoration` did not report it.

Lost a relation:

- **`withAllRelations` lost a relation named `constructor`** that a later layer spells, once the source was saved as JSON.

For callers: `field.valid` is `true` for every column the lens shows with no list on the way, offered or not. `BuilderField.options` carry the label the decoration gives each value. `lensScopeSurface` with `labels`, over a lens json-rules refuses, gives an empty scope and not a `LensRefusal` when `at` names a column, as it did without `labels`.

## 0.42.4

`src/schema/decoration.ts` (1,727 lines) is now a folder of small files. Exports are unchanged. Splitting it showed these bugs, all fixed:

Lost a facet, or showed another, once a rule was saved and loaded:

- **A preset, or a facet's fixed `where`, holding a rule that is another facet's.** That rule was put in the other facet's shape, and the one around it was no longer recognized. Where a preset still was, its variables lost their controls.
- **A preset holding a date or a pattern.** Any two of either also counted as the same value.
- **A preset that is an `if`.** It was never shown as the preset. An `IfNode` now has `hoist`, `atomic`, `variables` and `facetMode`, as a group and an array rule do.
- **A facet inside an `if`, a `filter`, an aggregate, a list named from an outer scope (`$$.orders`), or a list whose model has no facets of its own.** Its fixed clause showed as an editable row.
- **A path that ends one relation past its list (`orders.region.code`).** It was matched by its last name alone, so it also claimed rules on `orders.code`. Its rows can now pick that column.
- **A facet whose `where` did not come first in a branch, or not in order.** It is now found in any order, as a collection's is.
- **A rule that several facets could be.** Among branches, or lists with as many fixed clauses, it was the first listed. It is now the one with the most fixed clauses, then the one whose value it reads, then the one with the longer path: `account.region` over `account`.
- **A list's facet without a `where`, once its rows were in a group inside a group, or in an `if`.** Its rules are now found at any depth.
- **A branch claimed a group with rules on other fields,** which its picker does not have.
- **An array rule whose `condition` was saved without a group**, and a `Json` value column read with a bracket (`meta["color"]`).
- **A dropdown's pick that is also a preset of the list's model** showed as that preset.

Turned into another facet it could also be, or into none, in a session:

- **A facet just picked, or switched to `raw` and back,** once its rows moved to another's fields: `account` to `account.owner`.
- **A branch without a `where`,** once all its rows were in one group.
- **A preset that is one rule,** once its variable was set to what another preset is fixed at.

Changed the rule or how it shows:

- **A flat rule gained a group on load** at the root, inside a branch, or in a facet's own rows, where the builder shows no facet.
- **Picking from a facet's dropdown** hid the fixed `where` among the rows if it did not come first, and replaced it if it was on the dropdown's own field. A pick that replaced a row left the dropdown blank, and one beside a last row on the same field asked for both values at once.
- **Clearing a dropdown** left the other rows on its field to be replaced by the next pick.
- **A facet that is a whole list** offered no array operators. Where a facet on one of its columns was listed first, picking it inserted a plain array rule.
- **Picking a facet whose first field has a dropdown** started with a blank row on that field, which stayed beside what the dropdown then picked. A branch now starts on a column without a dropdown, if it has one, and no such row stays.

Offered or passed a facet that makes no valid rule:

- **A path over a list that leads to no value, or to one the lens hides.** `validateDecoration` reports it, and the picker does not offer it.
- **A selector on no field or through a list, and a `where` the lens refuses.** All are reported.
- **A `where` or a preset json-rules refuses,** as `between` with one value, and a `defaultWhere` of `empty`, `notEmpty` or a count, which make no rule with the facet's rows alone. All are reported.
- **A facet's `kind` offered operators its stored column refuses**, as `before` on text. A `Json` column takes all of a kind's.
- **A preset's option or default its column does not offer,** in a list (`in`), on a field named by scope (`$.status`), or on what an aggregate picks. It is reported.
- **Two facets whose `where` has the same clauses in another order.** They are reported as colliding. Two whose clauses are on different lists (`orders.code`, `orders.items.sku`) no longer are.
- **A model's facets under `Model`, where those under `map:Model` take their place,** were checked against that model and reported.
- **A preset that also has a `path` or a `where`,** which are not read, lost its variables' labels or controls, and took that field out of the picker.
- **A model named `constructor`** had a facet list in every decoration.

For callers: `scopedDecoration` gives a decoration with no facets, not `undefined`, for a model that has none; and `validateDecoration` lists its messages in another order, with those for a collision, a misplaced `typedValue` or `where`, and a preset's bad default reworded.

## 0.42.3

`src/builder/buildNodes.ts` (1,781 lines) is now a folder of small files. Exports are unchanged. Splitting it showed these bugs, all fixed:

Threw:

- **Removing a rule from an `if` or a `then`.** It now leaves a blank group there, as removing the root rule does. A group in either slot has no `remove`, as the root group has none.
- **Picking a custom field when one of its rows was a `true` or `false` literal.**

Made or kept an invalid rule:

- **Picking a `Json` or `Bytes` field** wrote an empty value beside `isEmpty`, which takes none.
- **Editing an aggregate compared with a path or a binding.** A typed value now replaces either, an operator that takes nothing, or another shape such as `between`, drops it, and re-pointing the list of a `sum` or an `avg` keeps it. A leaf's typed value replaces either too.
- **Editing a rule with `bindOptional` or an `offset`.** `bindOptional` goes with its binding. An `offset` stays until the operator takes none or the comparison goes.
- **Moving a pick to a column with other options,** an enum's or fetched ones, kept a value the new column does not offer.
- **Changing a field operator to a date operator** kept `coerceType`, `caseInsensitive` and `fuzzy`, which a date rule does not take.

Marked an invalid rule valid:

- **`useRuleBuilder`'s `validate` ignored `positive`**, so it passed rules the builder marked invalid.
- **A column comparison inside a count or an aggregate, where `toPrisma` refuses it.** The picker offered such columns too.
- **An aggregate's value outside the options of the column it picks**, an enum's or fetched ones. `aggregate.value` now has `valid`, as a leaf's value does.

Marked a valid rule invalid:

- **An aggregate over a column read through `coerceType`, through a relation (`account.balance`) or below a `Json` column (`meta.amount`).** Changing its mode or its `take` also dropped the column. A column of a related row is now compared as its own type, with its enum's values offered.
- **Every rule inside an array rule that `toSql` or `positive` refuses, and every array rule, aggregate or `if` inside an `if` that `positive` refuses.** Only the rule refused is marked now.

Offered the wrong things, or nothing:

- **An aggregate over rows hid a `take`, `skip` or `orderBy` that a target refuses**, so nothing showed why the rule was invalid and it could not be dropped.
- **An array rule offered a `filter` and a `window` under `toSql`, which takes neither**, and an aggregate offered a `condition` there.
- **A `Json` path below a related row's column that a facet offers (`account.meta.theme`) had no operators.**
- **A filter, a sort and an aggregate's column and condition offered the related model's presets and branch facets**, which they never recognize. They now offer the plain columns, with a leaf facet's label where it has one.
- **A grouped field read through a relation offered every partition's options.** `definition.uuid` is now cut by a clause on `definition.source`, and no longer by one on the pointing row's own `source`. A clause holding an axis to null cuts nothing.
- **An enum column of a related row could be compared with a column of another enum.**
- **A facet's rows that all sat on one relation offered that relation's columns only.**

Lost track of a rule:

- **An `if` rule, and every rule inside one, changed `id` when the rule above it was removed.**
- **A rule missing its `if` or its `then` was built as a leaf.** It is an `if` with a blank group to fill.
- **Clearing a branch facet's selector that was not picked** committed an unchanged rule.
- **A preset with no `label` had a blank badge**, and an enum value named `constructor` had no text label.

## 0.42.2

- **`positive` takes json-rules' values: `false`, `'strict'` or `'guardedExclusions'`** (json-rules 4.15.4), in `SurfaceOptions` and `useRuleBuilder`. Rename `positive: true` to `positive: 'strict'`; it means the same.
- **`'guardedExclusions'` also offers `notEquals` and `notIn`** on the row's own columns. One is valid with a literal value and an `exists` on the same column, both in the rule's outer `all`; anywhere else the builder marks it invalid. The permission and entitlement builders still use `'strict'`, so they offer the operators they did.

## 0.42.1

- **The builder strips its own `__` keys before asking json-rules whether a rule is valid.** json-rules 4.15 refuses unknown keys, so every edited rule would have shown as invalid.
- **Fixed: `stripMeta` emptied a `Date` or `RegExp` value to `{}`.** It now copies plain objects and arrays only.

## 0.42.0

- **Settings move to `@inixiative/globals` (breaking):** a new peer dependency, with `@inixiative/json-rules` ^4.14.0. `rulesBuilder.filter.caseInsensitive` and `rulesBuilder.filter.fuzzy` keep their paths and defaults; set them through `engineGlobals` from `@inixiative/globals`. The unused `RulesBuilderEngineGlobals` type is gone.
- **`./permissions` needs `@inixiative/permissions` ^1.4.0 (breaking):** it declared ^0.30.0, which no app on permissions 1.x satisfied.
- **`buildEntitlementGrantRoot` moves to `./permissions` (breaking)**, with its types. It now flags a null check permissions would refuse in an entitlement `where` (one with no `exists` on the id field beside it); it showed as valid.
- **Fixed: a CommonJS TypeScript consumer got the ESM types**, so the `rulesBuilder.*` settings did not typecheck there.
- **Preserve empty groups on emit and expose `GroupNode.warnWhenEmpty` (breaking):**
  - `useRuleBuilder`, `cleanValue`, and `cleanCategorization` no longer call `trimEmptyGroups` on every emit. Authored or imported empty groups (`{ any: [] }`, `{ all: [] }`, nested empty groups, and required `array.condition`) are preserved verbatim with editor metadata stripped and `coerceType` stamped. Callers that previously relied on `empty: { any: [{ all: [] }, leaf] }` scaffolds being silently trimmed should seed `{ any: [] }` in the blank branch or omit it so blank rules do not match every row.
  - Emptying an optional array/aggregate `filter` or aggregate `condition` back to `{ all: [] }` in the builder drops that optional key at the edit seam so compiled targets (`toSql`) stay valid.
  - `GroupNode.warnWhenEmpty: boolean` is `true` for authored empty groups (`operator.value === 'all'` evaluates to `true`, `'any'` to `false`) and `false` for non-empty groups, absent/invalid sub-condition placeholders, and canonical faceted groups whose hidden identity rows still apply (still `true` if a faceted group's empty rows group is `any: []`).
  - `trimEmptyGroups` is now an explicit meaning-preserving prune: it drops only redundant empty groups (`all: []` in `all`, `any: []` in `any`, optional empty `all` on `filter` / aggregate `condition` / `else`, and top-level `all: []`) while preserving semantic empty groups and array `condition` / `if` / `then` slots.

## 0.41.0: describeFieldPath and unified DecorationLabels

- **`describeFieldPath(scope, path, labels?)`** resolves a dotted path from `scope` through json-rules' `walkLensPath`, attaches display decor from `DecorationLabels` and the projected visit entry to every hop, and compacts multi-hop matches right-to-left (leaf-first) into `{ hops, spans, jsonSubPath, labels }` (or `undefined` where the path or scope is malformed or hidden by the lens). Hops and spans start from `scope` while each hop carries its canonical `anchorPath` from the lens anchor; paths below a `Json` column stop at the column with the tail in `jsonSubPath`; `labels` carries the compacted breadcrumb (`span.label ?? span.hops[0].field`, then `jsonSubPath`) while undecorated hops/spans keep `label: undefined` so callers can humanize undecorated hops.
- **2-map `DecorationLabels` replaces flattened label dictionaries (breaking):**
  - `DecorationLabels` (`{ models?, paths? }`) splits model-rooted keys (`models`: 0-hop `'Model'`, 1-hop `'Model.field'`, or N-hop partial suffixes `'Order.account.name'`, reusable across lenses) from anchor-rooted keys (`paths`: exact canonical dotted path from the lens anchor, compacting hops from the anchor through that position), and folds value labels onto each field entry (`FieldDecor = Decor & { values?: Record<string, Decor> }`). This eliminates collisions between anchor paths, bridge paths (`salesforce:Contact.arr`), and model-rooted keys, and lets `validateDecoration` validate `labels.paths` against the lens and `labels.models` field chains (and reject `values` on 0-hop model keys) against the lens's maps.
  - One shared hop-decor resolver now drives `describeScopeFields`, `describeFieldPath`, `describeFacets` (leaf, unfiltered branch, and unfiltered whole-collection facets — filtered/projected facets keep their own `facet.label` rather than borrowing unfiltered relation decor), `lensScopeSurface`, and value expression source pickers: `paths[anchorPath]` → longest matching model-rooted suffix in `models` (`map:Model.suffix`, then `Model.suffix`) → target model in `models` (relations only), resolving `label`, `icon`, and per-value `values` (non-relations only) independently (only a matched `label` determines span compaction). Rehydrated facet badges in `buildRoot` now also inherit field decor when the facet omits an inline `label`/`icon` (without leaking field decor onto presets or filtered facets).
  - **Removed:** `decorationSurfaceOptions`, `relabelRelations`, `describeModelFields`, `labels.maps`, `labels.fields`, `labels.values`, and `SurfaceOptions` / `UseRuleBuilderOptions` flat `labels`, `valueLabels`, and `icons` maps. `SurfaceOptions.labels` and `LensScopeSurfaceOptions.labels` take `DecorationLabels` directly; `modelDecor` takes `DecorationLabels | undefined`; `useRuleBuilder` reads labels from `decoration.labels`.
  - **Exported types:** `DecorationLabels`, `FieldDecor`, `FieldPathHop`, `FieldPathSpan`, `FieldPathDescription`.
- **Linting:** added `biome/no-object-from-entries.grit` to `biome.json` and migrated all `Object.fromEntries` calls to `lodash-es`.

## 0.40.0 — Headless rule editing

- `WindowControl.primarySort` edits one sort field through `setOrderBy` and preserves tie breakers. Clearing the field removes the order.
- `ValueControl.path.options` exposes a saved path missing from the scope groups.
- `PickOption<T>` keeps mode, group and sort choices typed. Translation overrides can only label declared choices.

## 0.39.0: typed value fields on collection facets

- **`Facet.typedValue`** (`FacetTypedValue`: `{ keyBy, types }`): maps a picked selector option's value-type key on `keyBy` (one of the selector field's `groupBy` axes) to the element value field holding values of that type (e.g. `{ number: 'valueNumber', date: 'valueDate', json: 'valueJson' }`). Why: an EAV row stores one column per type (`value`, `valueNumber`, `valueDate`, `valueJson`), and a facet whose path names `value` compared every picked option as text, so "amount greater than 50" matched 9. Changing the picked option (through `setSelectorClause`, a hoisted `selectorClauses` edit, or `selectorClauses[i].remove()`) moves user rows on other value fields in the family (including dotted Json sub-paths and `if`/`then`/`else` branches) onto the active value field as fresh rules while preserving rows already on that value field, leading identity clauses, and unrelated fields; clearing the pick returns them to the path's own value field; new rows seed on the active value field regardless of model field order or nested model facets; and whereless facet recognition matches any value field in the family. A multi-pick or an unlisted key keeps the path's own value field.
- `validateDecoration` rejects `'typedValue'` on presets, non-collection, multi-hop, or dotted-leaf facets, facets without selectors, and any mapped value field that is not a direct non-relation field of the facet's elements.
- `FacetSelector` and `FacetTypedValue` are exported; `ArrayNode.selectors` and `GroupNode.selectors` carry `FacetSelector[]`.

## 0.38.0: every value says which input draws it

- **`ValueControl.input`** names the input a renderer draws (`text`, `number`, `date`, `boolean`, `select`, `multiSelect`, `list`, `range`, `dateValue`, `dateWindow`, `none`), decided once from the operator's value shape, the field's kind and its fixed values. Beside it: `text` (the value as an input shows it; only an ISO date string is cut to `yyyy-mm-dd`), `parseText` (typed text back to the value: blank is none, a bad number is none, a list splits on commas and reads numbers and booleans), `booleanOptions` for a boolean (kept apart from `options`, the allowed values), `range` (both ends, typed as their kind), `dateForm` (a fixed or relative date for `before` / `after`) and `dateWindow`. The aggregate's value control carries the same. Why: each renderer was re-deriving this from `shape` + `kind` + `options` and parsing date expressions itself.
- **`DateWindowControl`** edits a relative date as reference (`ago`, `ahead`, `this`, `last`, `next`), amount and unit, over json-rules' own readers and unit lists (4.9.3). A window those pickers cannot write back exactly (two units, two keys, an edge, a bound amount) is `editable: false` with `reset`, never rewritten unasked; no value shows empty pickers, not a default. The amount is written as given and json-rules' validation (the leaf's `valid`) judges it. Switching reference carries the unit (`3 months ago` → `last month`).
- **Labelled choices:** a group's `operator.options` (All of / Any of), a value's `modeOptions` (a value / another field / a binding), a literal leaf's `literal.options` (Always / Never) and a window's `directionOptions` (ascending / descending) and the date window's references and units, from `CONTROL_LABELS`; `controlLabels` on `useRuleBuilder` (and `SurfaceOptions`) overrides any of them per table.
- Needs `@inixiative/json-rules` `^4.9.3`.

## 0.37.0: readable operators, each listed once, and field icons

- Operator options now carry plain-English labels (`OPERATOR_LABELS`, e.g. `notIn` → "is not one of") instead of the raw operator name, on leaf, list and aggregate operators. `operatorLabels` on `useRuleBuilder` (and `SurfaceOptions`) overrides any of them, beside `labels` and `valueLabels`. Aggregate modes carry `AGGREGATE_MODE_LABELS` ("total", "average", "value"). Why: every renderer was keeping its own operator table to avoid showing users `notIn` and `dayIn`.
- A date field lists `between` and `notBetween` once. json-rules puts them in both the field and the date families, and the builder concatenated the two.
- A field's decoration icon (`labels.fields['Model.field'].icon`) reaches its option: `decorationSurfaceOptions` now returns `icons` beside `labels`, and `SurfaceOptions.icons` sets `BuilderField.icon`. Before, only relation icons got through.

## 0.36.1 — remove remaining cross-package and internal helper duplicates

- Replaced local `relationTarget` / `RELATION_KINDS` with `relationTargetOf`, raw `entry.values` reads in `describeFieldEntries` / `describeModelFields` with `declaredEnumValues` (guarded to `kind === 'enum'`), hardcoded match options in `buildCategorizationRoot` with `CATEGORIZATION_MATCHES`, and `shapeOf` with `valueExpressionShape` from `@inixiative/json-rules`.
- Replaced `usePermissionBuilder`'s hand-rolled `resourceInMap` check with `validateActionRule(true, { schemaMap, resource }).ok` and `suppliedMapNamesOf` from `@inixiative/permissions` (also rejecting pre-seeded models of supplied maps and bridges that cannot be walked from records).
- Consolidated internal `groupOperator` / `groupChildren`, `nodeId`, `fieldKindOf`, `listRelationScopeAt`, and `isIssuePathAtOrUnder` helpers across `core`, `schema`, `builder`, `values`, and `permissions`.

## 0.36.0 — delegate aggregate mode and result-type lookups to json-rules 4.9

Requires `@inixiative/json-rules` ^4.9.0.

- Delegated `AggregateControl` result typing and single-value `pick` detection in `buildRoot` to `aggregateResultType` and `picksOne` from `@inixiative/json-rules` (keeping the `Float` fallback while `sum`/`avg` has no column picked).
- Delegated `AggregateControl.modeOptions`, `AggregateControl.field` column filtering, and per-mode `compilesToPrisma` flags to `aggregateModesForKind` and `isCompiledAggregateMode` from `@inixiative/json-rules` (fixing `pick` reporting `compilesToPrisma: true` on numeric columns and scalar lists reporting `compilesToPrisma: true`).
- Removed unused `BuilderField.aggregatable` and mode-agnostic `BuilderField.compilesToPrisma` from `describeScopeFields` / `describeModelFields`.
- Handled `json-rules@4.8`'s `'date'` `ValueExpressionShape` in `buildValueExpressionRoot` so `DateExpr` nodes are no longer misclassified as lists.

## 0.35.0 — the permission builder takes permissions' one schema map

Breaking, with no compatibility path. Requires `@inixiative/permissions` ^0.29.0 and
`@inixiative/json-rules` ^4.7.0.

Why: permissions 0.28 folded the rebac schema into the schema map (Aron 2026-11-23: "They should
all just be part of the schema map"), so the builder no longer takes the two side by side.

- Nothing is called bare `map`: the option is `schemaMap`, as in permissions 0.29.
- `usePermissionBuilder({ value, onChange })`: `value` is the `SchemaMap` being edited; the `map`
  option is gone, and `onChange` hands back the schema map with its `permissions` changed.
- `useActionRuleBuilder` and `buildActionRoot` take `{ schemaMap, resource, action? }`; `schema` is
  gone.
- `useTransitionBuilder({ value, onChange, schemaMap })`: `permissions` is gone, the rules are the
  schema map's.
- `RebacSchema` is no longer exported (permissions dropped it).
- A model of a supplied map (`actor:User`) is not a resource: the builder does not add one, and
  hands back no rule to edit for it. Which maps are supplied comes from permissions'
  `suppliedMapNamesOf`.
- A resource is `map:Model` among the schema map's `fieldMaps` (`db:User`), read with json-rules'
  `parseEndpointKey`; a bridge's far end is matched with `endpointKey`.
- A node's issues come from one `validateActionRule` call; `issuesForRuleReadsOutsideLens` is no
  longer called (permissions no longer exports it).

## 0.34.0 — editors for computation and evaluation; the permission builder reads permissions' lens

Breaking, with no compatibility path (no users outside the example app).
Plans: `docs/plans/0.34-computation-and-evaluation.md`, `docs/plans/0.34-permission-builder-on-permissions-lens.md`.

- **Value expressions, categorizations, entitlement grants:** `buildValueExpressionRoot` /
  `useValueExpressionBuilder`, `buildCategorizationRoot` / `useCategorizationBuilder`,
  `cleanValue` / `cleanCategorization`, `buildEntitlementGrantRoot`. Why: derived
  enrichments are cases of a condition and a computed value (Aron 2026-11-18: "the categorized
  builder, the value picker, and the evaluation picker"), and Kingdom's Signet issuing needs the
  same pieces plus an entitlement editor.
- **Conditions:** aggregate modes from json-rules, the full window (`orderBy`, `take`, `skip`), an
  `IfNode`, and the `positive` gate.
- **A `pick` in an aggregate rule** (json-rules 4.5). The aggregate control asks json-rules what
  the mode takes: `modeOptions` are the modes every declared target runs (`pick` is `check()`
  only), the column picker offers what `aggregateModesForKind` says the mode reads, and the
  operators are `getAggregateOperators(mode, { list })` (one picked value compares as its column
  does, a list takes `contains` / `notContains` of one member). `value` is a leaf's value control
  without its modes (`Pick<ValueControl, 'current' | 'shape' | 'kind' | 'options' | 'set'>`, was
  a number or a pair): `kind` is the kind json-rules types the aggregate as, with `coerceType`,
  and `options` a picked column's allowed values. A scalar list is read without a column
  (`sum` over `Int[]`, a pick over `String[]`). Changing the mode, the column, the list or `take`
  drops what no longer fits: a column the mode does not read, `coerceType` once the mode or column
  moved, the operator with what it is compared with (a value, a path or a binding) when the mode
  does not offer it or the pick turned from one value into a list, and what it is compared with
  alone when the kind compared changed. Why: 4.5 added `pick` to `AGGREGATE_MODES`, and the
  control, written for `sum` / `avg`, offered it with threshold operators over numeric columns.
- **`SurfaceOptions.rowKey`** (json-rules 4.6 `validateRule({ rowKey })`): with `positive`, a null
  check is valid beside an `exists` on its row's key.
- **Under `positive` a leaf is judged in its rule, not alone:** it is invalid where json-rules
  reports an issue for the whole rule at its path. Why: a comparison is positive by what is
  conjoined with it (an `exists` beside a match, a row key beside a null check), so a leaf
  judged alone was marked invalid in rules json-rules accepts.
- **`@inixiative/rules-builder/permissions`** is a new entry holding the permission and transition
  builders. They take permissions' `SchemaMap` (`map`), the object `createRebacCheck` takes, and
  author every rule in the lens permissions judges it in (`lensesAtRow`, `lensesAtListItem`,
  `relationHopsFrom`, `declaredListsOf`, `issuesForRuleReadsOutsideLens`, `validateActionRule`;
  peer `@inixiative/permissions` ^0.27.0). Why: the builder built its own views (every relation,
  `__actor` on every model, its own `@permissions(down)` parse), which offered rules
  `validateSchema` refuses. `rawResources.ts`, `resourceView` / `listRelations`, and
  `useActionRuleBuilder`'s lens `source` mode are gone; `useTransitionBuilder` takes `map`,
  `permissions` and an optional `predicateLens`.
- **Permissions:** `self` gone (permissions 0.7 replaced it); the list arm (`kind: 'list'`); a
  `{ rule }` reads the map's supplied rows (`actor:User.id`, permissions 0.26) from its own row
  and offers positive operators only, under permissions' row key (`permissions.idField`), so a
  null check beside an `exists` on the key is valid as permissions 0.27 accepts it; every node
  carries permissions' `issues`: a read outside its lens, and what the gate refuses (a negated
  condition, a match with no `exists`, a bare null check). An issue below a node that no child
  node carries shows on that node (a list arm's `arrayOperator`), and a list arm saved with no
  condition builds. Why the gate's issues: permissions refuses those rules when the schema is
  installed, and the builder showed nothing until then.
- **Peer `@inixiative/json-rules` ^4.6.0** (was ^4.2), `@inixiative/field-map` ^0.1.2. A value
  expression offers `pick` (4.5: the window's values, one for `take: 1`, else a list).
- **Removed:** `lensValuePicker` (it emitted paths through a to-many relation, which json-rules 4
  refuses; the value editor reads `lensScopeSurface`).
- **`docs/VERBS.md`** catalogs every exported function, with a test that fails when one is missing.

## 0.33.0 — json-rules 4.2 and @inixiative/field-map

- **Peer `@inixiative/json-rules` ^4.2.0** (was ^3.17). 4.0's lens gate refuses a rule path past a
  to-many relation; 4.2 takes the schema map from field-map (Aron 2026-11-18, R-2026-11-18-11).
- **`@inixiative/field-map` ^0.1.1** is a dependency. Schema maps (`usePermissionBuilder`,
  `useTransitionBuilder`, the example workspace) are field-map's `FieldMap`; maps a lens has
  projected or stitched (`LensBuilderSource.maps`, the narrowing editor) are json-rules'
  `LensFieldMap`, which carries bridges and options.
- No behaviour change: the full check passes (429). The composed editors for computation and
  evaluation follow in 0.34.0.

## 0.32.0 — the filter's string match is an engine setting

- **Peer `@inixiative/json-rules` ^3.17.0.**
- **`rulesBuilder.filter.caseInsensitive` / `rulesBuilder.filter.fuzzy`** in json-rules'
  `engineGlobals` (the one engine interaction point shared with permissions and transitions) hold
  `useFilteredCollection`'s default string match: case-insensitive, `fuzzy: { maxRatio: 0.2,
  maxDistance: 1 }`, as before. An app sets them once; a call's `caseInsensitive` / `fuzzy` still
  win.

## 0.31.0 — validity is json-rules' answer, on the builder's targets

Breaking, with no compatibility path (no users).

- **Peer `@inixiative/json-rules` ^3.5.0.**
- **`builderSource(lens, { sourceValues })`** (and `LensBuilderSource`): the serializable source a
  builder authors against, read off a lens path by path — the lens's model-keyed surface
  (`projectLens(…, { by: 'model' })`) and one layer whose `root` spells, at each path the lens
  shows, exactly its columns (`picks`), enum values (`enumPicks`) and relations. Composed, it
  gates each path as the lens does (a column one visit of a model shows is not offered at
  another), and it ships no clamp and no bridge. Replaces app-side builder
  sources (one per condition schema, and the AI conditions vocabulary), the `surfaceNode` walk inside
  template's `emailSurface` (and its Kingdom and Tribe ports), and app-side relation trees over
  email slots (each email slot's node is the slot's builder-source root: per-path
  picks where the tree turned on the slot's relations over a by-model union).
- **`withAllRelations` spells every path a later layer spells in the first layer.** A later layer
  could only restate a hop the model-default tree reached (`org.parent` past it threw
  `not_visible`); each later layer's `root.relations` is now turned on, hop by hop, in the first
  layer's `root.relations`, over what it already says — turn-ons only, the later layer's picks,
  omits and clamps stay its own. Replaces app-side relation trees
  (one hop at the anchor plus the config's spelled tree): such a lens becomes
  `withAllRelations` over its redaction and config layers.
- **`validate(target)` passes the schema.** `useRuleBuilder().validate` called `validateRule`
  without `map`/`mapName`/`model`, so it refused every column compare toPrisma compiles and
  contradicted `describe()`. It now passes the narrowed lens's root, as json-rules
  `describeRule` does.
- **A node's `valid` includes every target.** A leaf and an array/aggregate node are valid when
  the lens gate passes and json-rules `validateRule` (with the lens's schema) passes on each of
  `targets` (default `check`). A column compare toPrisma can't compile (different types, an
  enclosing scope, a bare root path below a relation) is no longer reported valid.
- **The path picker offers only compilable refs.** `value.path.scopes` lists refs of the field's
  own kind (an enum: its own enum type) that every target takes; a scope with nothing to offer
  is left out (under toPrisma, every enclosing `$$.` scope).
- **Aggregates defer to json-rules.** The builder's copy of the engine's aggregate rules
  (`validateAggregate`, which refused any window) is deleted. `filter` is offered on an
  aggregate where every target takes a window (check, toPrisma; not toSql) or one is already
  authored. The aggregate target picker's own validity (a number, or a check()-only Json column)
  still folds into `valid`.
- **`useActionRuleBuilder` rel walks are gated by the lens at every hop.** Each hop reads the
  view's visit at the path walked so far; deeper hops no longer read the raw record (which
  offered `account.parent` where the lens refused it). `BuildActionOptions.resourceFields` is
  now for raw-record builders only (`usePermissionBuilder`, `useTransitionBuilder`, which gate
  the record itself).
- **Removed `runSources` and `SourceRows`.** It re-implemented source materialization wrongly
  (dropped grouped sources, picked labels differently, ignored a bridged source's `recheck`, took
  no clock). Use json-rules `toSourceQueries` + `materializeSourceQuery` against a database, or
  `materializeSources(lens, rows, { now })` over rows in hand. `SourceValues` is still
  re-exported from json-rules.

## 0.30.0 — json-rules 3.4: relations are fields, off until the narrowing turns them on

Breaking, with no compatibility path (no users).

- **Peer `@inixiative/json-rules` ^3.4.0.** A relation is off until the source's first
  narrowing turns it on (`root.relations`, `mapDefaults…models.M.relations`); a bare
  source offers its anchor's columns only.
- **Gated against the narrowed lens, never the surface.** 0.29 validated, coerced and
  described every rule against `projectLens(…, { by: 'model' })`, which is a bare lens —
  under 3.4 every relation rule was invalid, coercion skipped relation paths and
  `describe()` errored. The leaf/array `valid` flags, `coerceRule`, `describeRule` and
  preset validation now read the narrowed lens.
- **Fetched values are held per path.** The surface used to carry `sourceValues` per model,
  so the gate refused a value outside a fetched set on every path to that model. The gate
  now knows no fetched set (json-rules takes no per-path `sourceValues`); a leaf's `valid`
  folds in its `value.valid` — the set the visit offers, fetched options at their own path
  cut to the values the schema allows — and preset variable options are checked against the
  slot's visit the same way.
- **Each scope reads the visit the lens shows on its path.** `resolve(source)` returns a
  `LensView` — `{ lens, mapName, model, visit(at) }` — each visit resolved on demand by
  json-rules `lensVisit` (the gate's own rules; nothing is enumerated, so any schema is
  cheap). An element scope reads the visit at its relation's dotted path, so its own
  relations stay (0.29 re-anchored a bare lens there, which drops them), and a relation the
  lens doesn't show on that path — off, or outside the model-default tree — is not offered. Decoration facets resolve,
  seed, match and stamp through the same visits; branch fields follow only relations the
  lens turns on.
- **API.** `buildRoot(condition, view, …)`; `describeScopeFields(scope, opts)` beside
  `describeModelFields` (which reads a model-keyed Lens); `createView`, `viewRoot`, `viewAt`,
  `visitOf`; decoration functions take a scope (`ViewAt`) where they took a Lens, and
  `validateDecoration` / `useFacetFields` take the view. `useRuleBuilder` returns `lens`
  (the narrowed lens) and `view`.
- **`validateDecoration`** gates presets in situ against the narrowed lens, wrapped in the
  array rules that reach their scope; a `models[…]` list validates at every element scope
  the lens reaches through a list relation, and one that is never an element scope (the
  anchor, a to-one-only model) is reported.
- **Layered sources.** `RuleBuilderSource.narrowing` may be a list of parent-less layers,
  outermost first; `composeNarrowed` chains them. `withAllRelations(source)` turns every
  relation on in the first layer: every model's at the model defaults (json-rules grows them
  as a tree, each model once at its nearest reach) and the anchor's own spelled at the root,
  so a raw record's self-relations are on.
- **Permissions and transitions gate the raw record:** `rawView(source)` — the view of
  `withAllRelations` over the record; its rel walks read every relation of each resource.
  `buildActionRoot` takes `view`.
- **`lensValuePicker` / `lensScopeSurface`** walk the visits the lens shows; their start is
  `{ at }` (a dotted path from the anchor) instead of `{ mapName, model }`, and a loop portal
  carries its own `at` to re-anchor with. The model-repeat cut is gone: the lens decides how
  deep a path goes (a spelled `owner.manager.name` is reached).
- A dotted list field no picker offers (`account.contracts` outside a branch) resolves its
  relation through the visits, so its condition subtree is built rather than hidden.
- `validateDecoration` reports a `models[…]` violation once, naming every visit it holds at,
  and walks only visits that can reach a `models` key's model.
- `useFilteredCollection`: json-rules 3.4's `materializeSources` throws on rows missing a key a
  source or the grants on its path read — the collection in hand must carry them.
- A bare value `path` is a root-row column in 3.4 (`context` is gone); docs no longer call it
  a context ref.
- Example: the Builder tab authors against the ref's source (layers included) and gates
  against its narrowed lens; `vip-active` turns `orders`, `enrichments` and `crm:Account` on;
  narrowing where-editors read their menu with every relation on; the decoration validator
  and path picker read views.

## 0.29.0 — json-rules 3.0

- **Peer `@inixiative/json-rules` ^3.0.0.** Every call reads 3.0's one name per verb:
  `projectLens(…, { by: 'model' })` for the surface, `validateRuleInLens` for the gate,
  `coerceRule`, `readScopeRef`, `materializeSources`, `toSourceQueries`.
- **An operator's shape is read in its family.** `between` is both a field and a date
  operator with different operands, so `valueShapeForOperator(operator, family)` takes
  the family (`'field' | 'date' | 'array'`), as `getValueShape` now does. A leaf reads it
  from whether it carries `operator` or `dateOperator`; the array-node category comes
  from the catalog's `count` / `predicate` shapes instead of a local list.
- **The aggregate threshold picker offers every comparison.** Every target compiles them
  all in 3.0 (`toPrisma` gained `notBetween`), so the `targets` narrowing is gone and a
  `toPrisma` builder now offers and accepts `notBetween`.
- **`notStartsWith` / `notEndsWith`** appear on string fields: operators come from the
  catalog.
- Example: field-map and narrowing checks use the throwing `assertValidFieldMaps` /
  `assertValidNarrowing` (3.0's `validate*` return `{ ok, errors }`); the Builder tab
  lists the lens gate's `errors` with their codes.

## 0.28.0 — scope refs: reach the enclosing element from inside an array rule

- **The descriptor knows its enclosing scopes.** json-rules 2.23 resolves `$$.`, `$$$.`, …
  up the array-operator stack on `path` and on `field`. `LeafNode.scopes` and
  `ArrayNode.scopes` list the enclosing element scopes a prefixed `field` may name
  (nearest first, values pre-prefixed for `field.set`); in path mode `value.path.scopes`
  lists the current row as `$.` followed by each enclosing scope, values only.
- **A prefixed `field` resolves against the scope it names** — kind, operators, enum set,
  Json sub-path seam, and relation descent for a prefixed list field all come from the
  ancestor; `field.set('$$.creditLimit')` commits the prefixed name.
- **Validity is judged in situ.** A node is gated wrapped in the array rules it sits under,
  against the anchor lens, so the gate sees the same scope stack `check()` will. Out of
  bounds (`$$$.` one array deep) and unknown ancestor fields are invalid.
- Peer `@inixiative/json-rules` ≥ 2.23.0 (`resolveScopeRef`).
- Example: `User.creditLimit` + a saved "over-limit order" rule (`total > $$.creditLimit`
  inside `orders any`); both renderers offer scopes as option groups and pick paths from a
  select instead of a free-text box. The Builder tab no longer rebuilds the editor's source
  on every draft edit (which re-emitted the draft in a render loop) and remounts the
  uncontrolled editor when a saved rule is loaded.

## 0.27.0 — the aggregate threshold picker follows the declared targets

- **The threshold comparisons come from the engine, narrowed per target.** The list was
  a local constant that hardcoded the `toPrisma`-safe subset for every consumer, so a
  `check`- or `toSql`-target builder lost `notBetween` for a reason that does not apply
  to it. `aggregateOperators(targets)` now narrows json-rules'
  `getAggregateOperators(target)` the same way `operatorsForKind` narrows a field's, and
  the aggregate validity check reads the same list. Undeclared targets mean no
  narrowing, as everywhere else — a builder that must compile to Prisma declares
  `targets: ['toPrisma']` and sees exactly what it saw before.
- Requires `@inixiative/json-rules` ^2.21.0.

## 0.26.2 — an operator switch and its operand

- **Both operator setters drop a stale operand when the operand class changes.** The
  leaf setter dropped it only for a no-operand operator; the aggregate threshold
  setter never dropped it at all — so `equals -> between` left a bare value on a
  range operator, an invalid rule the UI gave no cause for. Now a scalar / range /
  list / date-value / date-window switch clears the operand on either setter, and a
  same-class switch keeps it: `equals -> greaterThan` and `equals -> contains` leave
  what the user typed alone.
- **`knownValueShape` / `operandClass`** — `valueShapeForOperator` for an operator
  the catalog does not know (a rule persisted by an older engine, or a decoration
  typo). `undefined` instead of the throw, so such a rule still builds (`shape:
  'none'`) and its control can switch away from it instead of tearing down the tree.

## 0.26.1 — preset variables: the builder's shape is the identity

- **A bare sub-condition template lost its card on the first tune.** The array
  sub-builder reads `condition`/`filter` through `asGroupRoot` and commits the
  group back, so tuning a variable under `condition: { field … }` rewrote the
  rule to `condition: { all: [ … ] }` and it no longer equaled the template.
  Templates, slot paths, ids, and recognition now all work on the builder's own
  shape — `normalizeGroups` (new in `core`, with `asGroupRoot` moved beside it):
  a bare and a grouped spelling are one facet, and each recognizes the rules
  the other saved. `descend` no longer compensates on the read side.
- **`FacetCondition`** — the declared type of `Facet.condition`: a `Condition`
  whose rules may carry `variable`. No cast on templates.
- **Precedence**: a matched preset is settled before any path facet (a leaf path
  facet on the same field used to preempt it by array order); an exact slot-count
  tie settles on `facetId`. `validateDecoration` reports two presets over one
  body with crossing slot sets as ambiguous.
- **`canonical`** erases `variable` only at rule positions — a `variable` key
  inside a rule's `value` is Json data.
- **`VariableControl.options`** are labeled by the slot's own control (the
  leaf's resolved value decor, `Model.field` keys included) instead of a bare
  field-name lookup; nested element surfaces now receive `SurfaceOptions`, so
  `labels.fields` reaches a nested slot's `label`.

## 0.26.0 — preset variables

- **Preset facets can leave value slots to the author.** A template leaf (or
  aggregate rule) carrying `variable: { default?, options?, range? }` in its
  value-source position — a sibling of `value` / `path` / `bind`, mutually
  exclusive with them — is a slot the user fills through the card while everything
  around it stays fixed. `presetSeed(facet)` is what the picker inserts (defaults
  filled; an open slot inserts with no value source, so the save gate blocks until
  filled). `matchFacet` recognizes a node that equals the template once each slot
  takes the node's own value source, ranking by fewest wildcard slots so array
  order never decides which card a rule wears. `facetId`/`canonical` erase a
  variable's body: defaults are editable, not identity. Atomic nodes expose
  `variables: VariableControl[]` — the slot's already-built `ValueControl` (or
  aggregate threshold control), its field/label, and the labeled `options`.
  `variableSlots(template)` for non-builder consumers. Zero variables is the
  0.24 atomic preset unchanged.
- **Aggregate rules can be presets.** `buildArray` offered no facet to an
  aggregate node (the whereless-prefix heuristic would misfire on a missing
  `arrayOperator`); it now offers the decoration's presets only, so an
  aggregate preset inserts *and* renders as its card.
- **`validateDecoration`**: a preset is validated as it inserts (`presetSeed`);
  each `options` entry is checked in its slot against the lens; `selectors` on a
  preset is a violation (previously silently ignored).
- Peer/dev `@inixiative/json-rules` → `^2.19.8` (`notWithin` / `notBefore` /
  `notAfter` in the operator catalog).

## 0.25.0 — `lensScopeSurface` (loop portals) + Json sub-path leaves open-ended

- **`lensScopeSurface(lens, { mapName, model, labels })` → `{ values, loops }`** —
  the scope-aware value surface. `values` are every leaf scalar/enum reachable
  through TO-ONE relations only, unbounded depth (the lens is the depth; cycles
  cut per path as before). A to-many relation is never flattened through — it is
  emitted as a **`LensLoopOption`** (`{ path, field, label, relation }`), the loop
  portal a consumer renders as an `{{#each path as=binding}}` entry point; the
  scope inside the loop comes from calling the surface again anchored at
  `relation` (`{ mapName, model }`). Scalar list columns stay values (`isList`).
  Replaces depth-capped flattening (`maxDepth` proxies), which both hid resolvable
  deep to-one chains and offered meaningless scalar paths through collections.
  `useLensScopeSurface` is the memoized hook form; leaf emission is shared with
  `lensValuePicker` (`leafOption`), which is untouched — consumers migrate on
  their own clock.
- **A Json sub-path leaf is open-ended.** A leaf whose field appends a sub-path
  to a Json column (`metadata.theme`) reused the base column's descriptor: only
  the Json operator set (isEmpty/notEmpty/exists/notExists — `equals` was
  unreachable) and the column's own `values`/`options` gated every value under
  it. Below the boundary the value is undeclared, so the leaf now takes
  `genericOperators` (the catalog's union across kinds, intersected across
  `targets`), reports no `kind` and no value options, and validates
  unconstrained. A leaf on the bare column is unchanged. The checker-side twin
  ships in `@inixiative/json-rules` 2.18.4 (`jsonSubPath` on `walkLensPath`);
  `LeafNode.valid` picks that up via the dependency floor.

## 0.24.1 — catch-all facets are sanctioned

- **A catch-all facet coexists with stricter projections on the same target.**
  `validateDecoration` no longer treats an empty `where` as a colliding prefix,
  and the selector-completion rejection is removed: a whereless facet (or one
  whose selector pick completes a stricter facet's identity) is the fallback,
  and the stricter facet wins on rehydration — deterministic refinement, not
  ambiguity. Pick `key = nps` under a generic "Custom Field" facet, reload, and
  the node upgrades to the curated "NPS" facet.
- Example app: compact form styling; selector dropdowns and the facetMode
  toggle in the shadcn renderer; a Decorations tab — author facets (anchor and
  per-model scopes, selectors, wheres) with live `validateDecoration` output,
  saved decorations selectable in the Builder tab.

## 0.24.0 — selector clauses are facet identity

- **A selector-backed facet's picked clause (the survey question, the badge
  name) is identity the `where` machinery can't see** — user data, not
  decoration, but absorbing it into an `any` corrupts the meaning identically
  ("answered THE question with one of these" → "answered it at all, OR gave one
  of these answers"). The canonical shape now hoists it next to the fixed
  `where`: `{ all: [...where, ...selector clauses, { all|any: rows }] }`.
  Ingest normalizes flat legacy trees into it; only the FIRST clause per
  declared selector field hoists (a duplicate stays an ordinary, visible row).
- **New node surface**: `selectorClauses` (real builder nodes for the hoisted
  clauses — dropdowns read/edit through them while the toggle can only re-key
  the rows group) and `setSelectorClause(field, value)` — the one write seam:
  replace at position, `null` removes, an array value writes an `in` clause,
  and a new clause conjoins ABOVE the rows group, never inside it. Present on
  collection nodes AND branch facet groups — one block-level seam
  (`writeSelectorClause`): a branch group writes at its own top, a collection
  at its own `condition`, and nothing ever writes across a model boundary.
- **A same-field clause counts as the selector's own ONLY when conjoined** —
  inside an `any` it is a disjunct meaning something else, so the write seam
  never replaces or removes it; a write conjoins outside and the disjunct stays
  an honestly visible row. (An already-corrupted `any` tree still matches and
  renders raw, unrewritten — repair is a migration, not a silent load-time
  semantic change.)
- **Per-model facets — recognition at every level, natively**
  (`Decoration.models`, keyed `map:Model` or `Model`): a model's facets apply
  wherever an array `condition` surface for that model is built, at any depth —
  declared once, recognized on every route, offered as picker seeds in nested
  builders. Paths are relative to the model, so every facet is single-hop at
  its own level by construction: identity never lives across a model boundary
  from the node that wears its chrome. Never at the anchor root (that is
  `facets`' curated set), never in `filter` subtrees or aggregate windows.
  Ingest re-anchors the same way: `stampFacetIds` recurses into each array
  node's `condition` with the related model's lens and facets.
- **Anchor facets no longer reach down traversal chains** (design-adversarial
  ruling): a multi-hop path facet is a picker SEED only — the pre-traversed
  entry point stays, but recognition and normalization never descend a chain,
  so the inner block has exactly one possible owner (the model-scoped facet)
  and a nested-array user row can never be mistaken for a traversal hop. The
  outer seed and the inner recognition compose without knowing about each
  other. Grafted rows groups are never re-badged by inner recognition.
- **Stamps are scope-qualified** (`map:Model/facetId`, from the resolved scope
  lens): a stamp minted under another scope resolves to no facet and falls
  through to an ordinary search. `facetId` itself stays unscoped (it is also
  the picker field name and the whole-collection sentinel).
- **`validateDecoration` validates every scope**: each `models[...]` list is
  checked against the same lens construction the runtime scopes with (once per
  map binding for bare-`Model` keys), and a new collision class is rejected —
  facet B's `where` being facet A's `where` plus clauses on A's declared
  selector fields (a pick under A would rehydrate as B's fixed identity).
- **The seam never crosses a structural boundary** (adversarial findings):
  selectors apply only where the machinery can actually see the clause — a
  branch group or a single-hop collection (`selectorsApply`). The fixed `where`
  is untouchable even when it sits on the declared selector field (the clause
  search starts after the where prefix). On the live surfaces a clause in the
  FINAL position is never the selector's (a canonical tree always ends with
  the rows group), so what renders as a row is never replaced or deleted by a
  dropdown gesture. The seam exists only where every part of it is real:
  never on presence nodes (no condition surface) and never on presets
  (atomic). A hoisted clause node's `remove()` routes through the seam, so
  both removal gestures land on the same shape. Nested sub-roots are labeled
  with their OWN model's decor, not the anchor's.
- **Complex selectors**: an internal OR block whose every child is a leaf on
  the same declared selector field (`{ any: [q=Q1, q=Q2] }`) IS the selector's
  clause — hoisted as its own block so the rows toggle can't absorb it, and
  surfaced through `selectorClauses` as a group.
- Exported: `leadingIdentityCount(lens, facet, node)`, `writeSelectorClause`
  (one block-level seam for both node kinds), `selectorsApply`, `modelFacets`,
  `scopedDecoration`, `scopedFacetId`.

## 0.23.1 — adversarial fixes: disjunct identity never matches; no remove on the rows surface

- **An `any` compound never matches a where-carrying branch facet.** Identity is
  identity only when AND-ed — inside `any` the clause is a disjunct. Both the
  matcher and `leadingWhereCount` now require an `all` compound, so
  `{ any: [where, { all: rows }] }` (reachable via detach → toggle → re-attach)
  renders honestly raw instead of hiding the disjunct and displaying AND
  semantics over an OR rule.
- **The collapsed rows group exposes no `remove`.** The condition surface keeps
  the sub-root contract (`remove: undefined`); previously the rows group's own
  remove leaked through, letting one gesture delete every user row and strand
  the hidden identity.

## 0.23.0 — canonical facet shape; the lock machinery is gone

- **A facet's rule now carries an explicit user-rows group from birth**:
  `{ all: [...where, { all|any: [...rows] }] }`. Seeds emit it; ingest normalizes
  every recognized node into it (legacy flat rules, hand/AI-authored clause
  order, and the 0.22 nested-any toggle shape all land on the same canonical
  form — an `all` reorder plus a one-group wrap, semantics never change).
- **The rows group IS the facet's editable surface.** The builder hands a
  renderer the rows group itself — its toggle, paths, addRule, and children are
  real — and the identity is simply not part of the view. `lockedGroupView`
  (the flatten-the-nest view rewrite) and **`lockedLeading` are deleted**:
  there is nothing to lock because nothing user-controlled contains the
  identity. Removing the facet node removes the whole unit.
- **A non-canonical live lookalike renders honestly raw**: a hand-authored
  match mid-session gets the badge with every row visible and editable — its
  toggle visibly changes the rule and breaks the bind, instead of silently
  absorbing a hidden clause. (`facetMode` session detach shows the same true
  structure and is unchanged.)
- **Composition never extends a facet's umbrella**: recognition is per-node and
  exact; a facet claims precisely its own subtree. Reconciliation of multiple
  candidates is unchanged (validateDecoration forbids real collisions;
  most-specific identity wins for collections; resolved once at ingest and
  pinned by `__facetId` for the session).
- Renderer migration: drop any `lockedLeading` slicing — children are already
  exactly what should render.

## 0.22.0 — the facet ALL/ANY toggle keeps the fixed where AND-ed; `__`-prefixed meta keys

- **Facet toggle no longer ORs the identity clause into user rows**.
  On a locked group, toggling ANY writes `{ all: [...locked, { any: [...rows] }] }`
  and the new locked view flattens the nested tail back into a flat row list, so
  a renderer still sees one group whose operator reads `any`. Identity stays a
  leading AND — recognition needs no shape change. `axisSiblings` walks ancestor
  `all` groups so partition pinning survives inside the nested any; whereless
  facets read `all ?? any` (nothing to protect there).
- **Editor meta keys are `__`-prefixed**: `_id`/`_groupId` → `__id`/`__groupId`
  (`__` marks internal values; a single `_` is for unused bindings — matching
  json-rules' `__step`). Session-only: `stripMeta` removes them before `value`
  emits, so no persisted rule changes. Group rewrites share one `groupMeta`
  carry-over, so no rewrite sheds a group's `error` annotation; facet
  canonicalization drops meta by the same `_`-prefix rule.
- **`operator.set` drops the stale operand on isEmpty/isNotEmpty** — validateRule
  rejected it, leaving the leaf permanently invalid with no visible cause.
- **A DateTime field seeds its default rule from the date catalog** (`before`),
  not full-timestamp `equals` (a calendar-picked day almost never matches).
- **Session facet detach — `facetMode` + `__facetId`, the escape hatch from facet
  capture.** `__facetId` is the node's own facet state: the facet's id when
  attached — stamped once at ingest (`stampFacetIds`, exported) so recognition
  is pinned rather than re-derived as siblings change — `null` when the user
  detaches to raw (recognition suspends; hoist/lock drop; identity rows render
  as plain editable children), absent when the node is open to search. The
  `facetMode` control on hoisted group/array nodes toggles faceted ⇄ raw;
  re-attach deletes the key and re-scans, recapturing iff the rows still form a
  facet. Session-only: `stripMeta` drops the key before `value` emits, so a
  saved rule always reloads faceted.
- **The pin never exempts a node from being its facet's shape**: a stamped id is
  structurally re-verified against the pinned facet alone, so an edit that
  removes the identity (e.g. switching the collection operator to a presence op)
  breaks the bind honestly instead of leaving a badge over a drifted rule.
- **Out-of-order identity blocks are normalized at ingest**: subset matching
  accepts the fixed `where` anywhere in the block, but the toggle lock keys off
  the leading prefix — ingest now hoists identity clauses to leading (an `all`
  reorder, semantics unchanged), so the lock engages for hand/AI-authored order.
- Requires `@inixiative/json-rules` ^2.18.3, whose `toPrisma` no longer compares
  non-String columns to `''` — the other half of the same incident.

## 0.20.0 — sibling-derived partition pinning (dependent vocabularies)

- **Author-time pin, inferred from the rule itself.** A grouped field (surface
  `groupBy` axes, json-rules 2.18) narrows its options to the partition selected
  by conjoined sibling clauses on its axes — `equals` pins one key, `in` a union,
  several clauses intersect; only `all` blocks pin; bind/path/unset never pin.
  The pin derives FROM the semantic clauses, so the picker can never promise a
  narrower vocabulary than the rule enforces — and it narrows `enumValues` too,
  so `ValueControl.valid` gates on the pinned set. Cascades (source → field →
  value, country → state) fall out of ordinary authored clauses.
- **`Facet.group` removed** (shipped 0.19.0, unconsumed): the facet's fixed
  `where` IS the sibling that pins, making the static stamp redundant — and its
  where-less form was exactly the unsafe state (picker narrower than semantics)
  the inference forecloses.
- **`matchFacet` collection identity is subset-matched** (order-tolerant): a
  saved or AI-authored block carrying the identity clauses in any order still
  collapses to its facet; when several identities are contained, the most
  specific wins. Positional `lockedLeading` hiding still requires a leading
  identity block.
- **`Facet.selectors`** — declared inner selector rows (`{field, label?,
  anyLabel?}`), surfaced verbatim on a matched `ArrayNode`, so renderers draw
  "Field: [Any ▾]" dropdowns generically instead of hardcoding paths.
- `PickOption.group` → `groups?: string[]`; `BuilderField.groupBy` carries the
  axes. Requires `@inixiative/json-rules ^2.18.0`.

## 0.19.0 — grouped sources reach the picker

- **`BuilderField.options`** — `describeModelFields` now carries the surface's option set verbatim (`{value, label?, group?}`, json-rules ≥ 2.17) instead of flattening it into `enumValues`/`enumLabels` (which remain, derived, for renderers that don't partition). A leaf's `ValueControl.options` carries `group` too, so an undecorated grouped field renders as one sectioned select.
- **`Facet.group`** — a facet may pin its value picker to ONE partition of a grouped source: only options whose `group` matches survive (`options` filtered, `enumValues` re-derived). Presentation only — the group never enters the rule, and identity/rehydration stay path + fixed `where`. This completes the 2-level EAV flow: one facet per custom field, its dropdown auto-populated with exactly that field's values. Multi-group membership is row multiplicity (one option per `(group, value)` pair), never a group array.
- Peer dep raised to `@inixiative/json-rules ^2.17.1` (`SourceOption.group`).

## 0.18.1 — facets lead the picker

- **Facets sort ahead of the anchor model's raw fields** in `useRuleBuilder`'s field list (`[...hoisted, ...anchorFields]`, was the reverse). They are the named, curated entries a decoration exists to surface — the "pre-root" picking layer — so a decorated builder opens on them.
- Example drop-in renderers now demonstrate the renderer contract the types already spec: an array/group with `hoist` collapses to its facet badge (icon + label), `lockedLeading` identity conditions are hidden, and a group's `label` (retagged root or branch-facet name) renders as its title.

## 0.18.0 — `Decoration`/`Facet`: hoist & relabel lens paths into the root selector

- **`Decoration`** — a presentation-only layer over a lens. Each **`Facet`** pre-traverses the lens graph and raises a chosen location up to the builder's root field selector, additive to the anchor model's own fields. Every facet emits its real dotted path (bridges included) as the rule `field`, so json-rules resolves it unchanged — the lens stays the sole source of truth, and absent a `decoration` the surface is byte-for-byte identical.
- **Four facet kinds**, chosen by the path's shape against the lens: **leaf** (a directly rule-able field, incl. bridge-crossing paths like `salesforce:Contact.arr` — other sources reachable at the root); **branch** (a to-one relation → a scoped sub-group whose picker is the related model, leaves emit `account.*` paths); **collection** (a list relation → a top-level array node; nested lists recurse — `orders any (items any (sku …))` — never a flat list-crossing leaf, which json-rules silently mis-evaluates); **preset** (a `condition` instead of a `path` — a named alias for a whole pre-authored rule, dropped in as one atomic node).
- **Two `where`s.** `where` is the facet's fixed identity (leading condition(s), the only thing rehydration matches on); `defaultWhere` is the editable per-boundary array-traversal operator list (one op per list crossed, default `any`). The EAV pattern falls out: `customFields any (key='nps' AND value…)` reads as one field **"NPS"**, with a `kind` override typing the untyped `value` column so operators are correct.
- **Relabeling** keyed structurally (`Model.field`) or by path (path wins); inline `label`/`icon` per facet; `labels.models` retags the root/anchor group and relation fields (`modelDecor`/`relabelRelations`); icons propagate to the picker menu options.
- **Rehydration** — `matchFacet` recognizes a saved node/group as its named facet (by the fixed `where`, else by shared prefix or whole-condition equality) and collapses it back, so a saved aliased rule round-trips to its named entry instead of a raw builder.
- **`validateDecoration`** enforces the collision-free guarantee that makes reverse-matching deterministic: no prefix-related fixed `where`s on a target, no duplicate ids, no unresolvable paths, no `where`/`defaultWhere` on a leaf, presets valid against the lens. `useFacetFields` runs it as a dev-only `console.warn`, so the invariant is enforced by the API, not just the docs. `facetId` canonicalizes the `where` so key order yields stable ids.
- **`decoration` option** on `useRuleBuilder` / `useFilteredCollection`. New exports: types `Decoration`, `Facet`, `Decor`; `describeFacets`, `matchFacet`, `decorationSurfaceOptions`, `useFacetFields`, `validateDecoration`, `facetId`, `consumedTopFields`, `branchFields`, `facetBranchScope`, `facetElementLeaf`, `isPreset`, `leadingWhereCount`, `whereConditions`, `modelDecor`, `relabelRelations`. Requires `@inixiative/json-rules@^2.16.0`.

## 0.17.0 — configurable `empty` scaffold; `setCondition(undefined)` clears

- **`useRuleBuilder({ empty })`** — what an absent `defaultValue` seeds to, replacing the hardcoded `{ all: [] }` (still the default). Lets a consumer scaffold a shaped blank builder — e.g. segments seeding `{ any: [{ all: [] }, { field: 'uuid', operator: 'in', value: [] }] }` for "rule-matched OR hand-picked members". Threads through `useFilteredCollection` via the shared options.
- **`setCondition(undefined)`** reseeds to `empty` — the "clear" gesture, symmetric with the mount seed. `asRoot` gains the `empty` parameter.
- Absence stays `undefined`-only, deliberately: a `null` from a DB row is the caller's to normalize at its own boundary, not a symbol the builder legitimizes (documented on `asRoot`).

## 0.16.0 — `useFilteredCollection` string-match defaults (case-insensitive + slight fuzzy)

- `UseFilteredCollectionOptions` now extends the engine's string settings (`Partial<EngineGlobalsState['string']>` — `caseInsensitive?`, `fuzzy?`), and the filter pass applies them via `engineGlobals.with({ string }, …)`. Defaults to **case-insensitive + slight typo-tolerance** (`{ caseInsensitive: true, fuzzy: { maxRatio: 0.2, maxDistance: 1 } }`): client search shrugs off casing and a single-char typo without any per-rule flags. Override per call (`{ fuzzy: false }` for exact). The override is scoped to the synchronous filter pass — global engine config is untouched. Requires `@inixiative/json-rules@^2.16.0`.

## 0.15.0 — `useFilteredCollection`: the headless builder over a collection in hand

- **`useFilteredCollection({ ...builderOpts, rows, checkOptions? })`** composes `useRuleBuilder` with the in-memory half of the rules duality, for collections fetched whole (calendar ranges, Kanban boards) where the server owns scope and the narrowing is display-only. One `Condition` owner (the builder), one option-folding seam (sourced fields materialize from the rows via json-rules 2.14's `sourceValuesFromRows`, folded through the builder's own `resolve`), stamp-once (the emitted `value` is already coercion-stamped; `data` is `rows.filter(check(value))`). Supersedes per-app filter hooks that double-owned the rule and double-folded `sourceValues` (`@template/ui`'s `useFilteredData`).
- `useRuleBuilder`'s `value` is memoized (was re-minted every render), so downstream `data`/effect memos keyed on it hold.
- `composeNarrowed(source)` extracted from `resolve` — the narrowed lens pre-projection, shared by the projection and the row materializer.
- Peer floor raised to `@inixiative/json-rules@^2.14.0` (`sourceValuesFromRows`).

## 0.14.1 — json-rules ^2.13.1 floor (deterministic DateTime coercion)

- Dependency floor raised to `@inixiative/json-rules@^2.13.1`: naive datetime strings anchor UTC during `coerceType: 'DateTime'` evaluation (2.13.0's tarball missed the fix).

## 0.14.0 — emit coercion-stamped rules (json-rules 2.13 `coerceType`)

- **`useRuleBuilder` emits coercion-stamped rules.** The cleaned output (`value`, `onChange`, `validate`, `describe`) runs json-rules 2.13's `stampCoercions` against the composed lens, so every field rule carries `coerceType` from its field kind — `check()` then compares widget-authored values (date strings, stringified numbers/booleans) against wire-format rows with no type inference. Array/aggregate nested conditions stamp against the related model; a seeded `coerceType` is preserved. Requires `@inixiative/json-rules@^2.13.0`.
- Not yet stamped: the permission/transition algebras' ABAC `rule` leaves (`useActionRuleBuilder`, `usePermissionBuilder`, `useTransitionBuilder`) — their leaves re-anchor on per-resource lenses, so stamping belongs at the leaf commit with the leaf's own lens.

## 0.13.0 — bind value-source, json-rules 2.12 option adoption, hooks tested

- **Bind value-source in the rule builder** + reference renderers: a rule value can bind to context (the `{ bind }` value source), surfaced by the copy-paste reference renderers.
- **Adopt json-rules 2.12's labeled option sets.** `runSources` emits `SourceValues.options` (`{ value, label? }[]`) instead of `values: string[]`, and `describeModelFields` reads a field's selectable set from `entry.options` (folded via json-rules), so sourced fields carry human labels in the picker. The example's narrowing editor handles the `Condition | SourceSpec` union. Requires `@inixiative/json-rules@^2.12.1`.
- **Fix:** calling `remove()` on a bare array-root node no longer throws (`removeNode: cannot remove the root`) — it clears to the empty group, mirroring the leaf-root behavior. Also fixes the junk `"undefined"` node id at the array root.
- **Tests:** lifecycle coverage for all five hooks (`useRuleBuilder`, `useActionRuleBuilder`, `usePermissionBuilder`, `useTransitionBuilder`, `useLensValuePicker`) — seed-once/controlled semantics, `onChange` suppression, descriptor-tree actions, and memo stability (+42 tests, 176 total).
