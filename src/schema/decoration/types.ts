import type {
  ArrayOperator,
  Condition,
  DateExpr,
  FieldKind,
  RuleValue,
} from '@inixiative/json-rules';
import type { Decor, DecorationLabels } from '../decor';

/** A selector row of a path facet: a dropdown on `field` instead of a hardcoded path. */
export type FacetSelector = {
  field: string;
  label?: string;
  anyLabel?: string;
};

/**
 * Typed value field mapping for a single-hop collection facet: when a picked
 * selector option carries a value-type key on `keyBy` (one of the selector
 * field's `groupBy` axes), `types` maps that key to the element value field
 * holding values of that type (e.g. `{ number: 'valueNumber', date: 'valueDate',
 * json: 'valueJson' }`). No pick, a multi-pick, or an unlisted key keeps the
 * facet path's own value field.
 */
export type FacetTypedValue = {
  keyBy: string;
  types: Record<string, string>;
};

/**
 * A named entry moved up to the builder's root selector. Two forms:
 *
 * **Path facet** — a pre-traversed entry point. `path` is dotted from the lens
 * anchor and may traverse any number of to-one relations (including `map:Model`
 * bridges). Its shape decides the kind:
 *  - reaches a scalar/enum through only to-one hops → a **leaf**: `{ field: path }`.
 *  - crosses a *list* relation → a **collection**: a top-level array node (a
 *    scalar operator over a list path silently mis-evaluates, so it must be a node).
 *
 * Plus, on a path facet:
 *  - `where` — **fixed**, non-editable, the facet's *identity*. It sits on the model
 *    its fields reference (where the path travels to), as the leading condition(s),
 *    and it is the only thing rehydration reverse-matches on. For EAV this is the
 *    `key = 'nps'` that makes the list read as one field "NPS".
 *  - `defaultWhere` — the **array-traversal layer**: one {@link ArrayOperator} per
 *    array boundary the path crosses to reach that model. Its length must equal the
 *    path's array-traversal count ({@link validateDecoration} enforces it); each
 *    defaults to `any` (the "contains" semantic). Editable defaults, not identity.
 *  - `kind` overrides an untyped `value` column.
 *
 * **Preset facet** — `condition` instead of `path`: a named alias for a *complete*
 * pre-authored `Condition` (e.g. "Mature" = arr > 1M AND employees > 500 AND …).
 * Selecting it drops the whole condition in as one **atomic** node — no field,
 * operator, or value pickers; it just *is* a rule. A saved node equal to the
 * condition collapses back to the name.
 *
 * A preset may leave value slots to the author: a leaf (or an aggregate rule)
 * carrying {@link Variable} in its value-source position — `variable` beside
 * `value` / `path` / `bind`, mutually exclusive with them — is a slot the user
 * fills through the card while everything around it stays fixed. Inserting fills
 * each slot with its `default` (an open slot inserts with no value source — the
 * save gate blocks until filled); recognition accepts any value source at a slot
 * and exact equality everywhere else. `{ bind }` in a template is NOT a slot: the
 * server fills it, the user never sees it. Zero variables is the plain atomic case.
 *
 * Purely presentational — the emitted rule is exactly what the engine runs.
 */
export type Facet = {
  path?: string;
  where?: Condition;
  defaultWhere?: ArrayOperator[];
  kind?: FieldKind;
  /** Declared inner selector rows (e.g. the field picker inside a source
   *  container): ordinary editable conditions on these fields that a renderer
   *  draws as dedicated dropdowns ("Field: [Any ▾]") instead of hardcoding the
   *  paths. Surfaced verbatim on a matched node. Options for the row come from
   *  the field's own source; a grouped value leaf pins off these siblings.
   *  Path facets only — a preset's editable slots are its variables. */
  selectors?: FacetSelector[];
  /** Maps a picked selector option's value-type key to the typed element value
   *  field holding values of that type (e.g. `value`, `valueNumber`, `valueDate`).
   *  Single-hop collection facets with selectors only. */
  typedValue?: FacetTypedValue;
  /** A preset: the complete pre-authored condition this facet aliases, its value
   *  slots optionally marked with {@link Variable}. When set, `path` and the
   *  traversal fields are ignored. */
  condition?: FacetCondition;
} & Decor;

type Templated<T> = T extends string | number | boolean | null | undefined | Date | RegExp
  ? T
  : T extends readonly (infer U)[]
    ? Templated<U>[]
    : T extends object
      ? { [K in keyof T]: Templated<T[K]> } & (T extends { field: string }
          ? { variable?: Variable }
          : unknown)
      : T;

/** What a preset facet's `condition` is: a `Condition` whose rules (leaf or
 *  aggregate — anything with a `field`) may carry `variable` in their value-source
 *  position. A plain `Condition` is one; a template with slots is not a valid rule
 *  until {@link presetSeed} instantiates it, which is the only place it becomes a
 *  `Condition` again. */
export type FacetCondition = Templated<Condition>;

/**
 * A value slot in a preset template — the value domain only. Everything else
 * lives where it already does: the control's label is the leaf's field decor,
 * option prose is the field's `values`, the value shape comes from the operator, the
 * allowed set from the lens.
 */
export type Variable = {
  /** What the slot starts as; absent = an open slot (required at save). A literal
   *  `RuleValue` / `DateExpr` only — never a `bind` or `path` (the engine can't
   *  resolve one nested in `value`, and a sibling one fails validation). */
  default?: RuleValue | DateExpr;
  /** A curated list of what the slot may be. For an enum/sourced field it must be
   *  a subset of the lens's set ({@link validateDecoration} checks). A saved value
   *  outside the list is shown untouched. */
  options?: (RuleValue | DateExpr)[];
  /** Bounds on a numeric slot — a builder-side gate, the engine doesn't care. */
  range?: { min?: number; max?: number; step?: number };
};

/**
 * A display decoration over a lens: hoisted facets plus model-rooted and anchor-rooted
 * relabeling. It renames and reorders what the builder *offers*; it never changes
 * what the lens admits or what the engine runs. Validate it with
 * {@link validateDecoration} so its facets can never collide on rehydration.
 */
export type Decoration = {
  facets: Facet[];
  /** Per-model facets, keyed `map:Model` or `Model` (`map:Model` wins). Applied
   *  natively wherever an array `condition` surface for that model is built —
   *  paths relative to the model, so every facet is single-hop at its level.
   *  Never at the anchor root, in `filter` subtrees, or aggregate windows. */
  models?: Record<string, Facet[]>;
  labels?: DecorationLabels;
};
