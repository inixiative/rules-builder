import type { AggregateMode, FieldKind, ValueShape } from '@inixiative/json-rules';
import type { RulePath } from '../../core/tree';
import type { Variable } from '../../schema/decoration';
import type { buildSortControl } from '../buildSortControl';
import type { ValueInputControl } from '../buildValueInputControl';

export type PickOption<TValue extends string = string> = {
  value: TValue;
  label: string;
  icon?: string;
  groups?: string[];
  /** Set on a compiled-mode (`sum`/`avg`) aggregate's column option: `false` marks a `Json` field,
   *  which `check()` and `toSql()` aggregate but `toPrisma()` cannot compile. */
  compilesToPrisma?: boolean;
};

/** One element scope a `$`-prefixed ref may name: its prefix (`$.`, `$$.`, …), the
 *  model's display label, and the fields pickable there, each option's `value`
 *  already prefixed so it can be handed straight to `field.set` / `path.set`. */
export type ScopeOption = { prefix: string; label: string; options: PickOption[] };

export type FieldControl = {
  value?: string;
  /** The fields to pick, and the one the rule names where neither they nor the node's `scopes`
   *  have it. */
  options: PickOption[];
  set: (name: string) => void;
  /** False when the lens shows no such field at the scope it names. One the picker does not offer
   *  (`account.age`, `account["age"]`) is valid too. */
  valid: boolean;
  /** The selected base field is a `Json` column → a freeform sub-path may be appended. */
  acceptsSubPath?: boolean;
  /** The current JSON sub-path (the segment after the base field), if any. */
  subPath?: string;
  /** Set the freeform sub-path: `field` becomes `base.sub`, or `base["a.b"]` for one that starts
   *  with a bracket. */
  setSubPath?: (sub: string) => void;
};
export type OperatorControl = {
  value?: string;
  options: PickOption[];
  set: (op: string) => void;
};
export type ValueControl = ValueInputControl & {
  current: unknown;
  shape: ValueShape;
  /** The field's kind (String/Int/Boolean/DateTime/Enum…) → pick number vs text vs date. */
  kind?: FieldKind;
  /** Present when the value is a constrained set (enum/sourced) → render a select/chips. */
  options?: PickOption[];
  /** False when the value falls outside the field's allowed (enum/sourced) set. */
  valid: boolean;
  set: (value: unknown) => void;
  /** 'value' = a literal; 'path' = compare against another field's value by dotted path;
   *  'bind' = a named binding supplied at execution time (`{ bind }`). */
  mode: 'value' | 'path' | 'bind';
  setMode: (mode: 'value' | 'path' | 'bind') => void;
  /** The three modes with their labels ({@link CONTROL_LABELS}`.valueMode`). */
  modeOptions: PickOption<ValueControl['mode']>[];
  /** Present in 'path' mode — the RHS field-reference path (e.g. `user.email`). `scopes`
   *  lists the value locations a scope ref may name: the current row as `$.`, then each
   *  enclosing array element outward (`$$.`, `$$$.`, …). A bare path is a root-row column
   *  (json-rules 3.4) — the outermost scope, offered here under its prefix. `options` keeps an
   *  authored path outside those groups visible. */
  path?: { value?: string; set: (p: string) => void; options: PickOption[]; scopes: ScopeOption[] };
  /** Present in 'bind' mode — the binding name resolved at execution time. */
  bind?: { value?: string; set: (name: string) => void };
};

/** Marks a node the builder recognized as a hoisted {@link Decoration} facet, so a
 *  renderer collapses it to the named field instead of raw internals. */
export type HoistBadge = { id: string; label: string; icon?: string };

/** A preset's editable slot, surfaced on the atomic node that wears the card:
 *  the value control the builder already built for the slot's own leaf (or for
 *  the aggregate threshold), plus the template's value domain. Everything else
 *  on the card is inert. */
export type VariableControl = {
  /** The slot's path, relative to the preset node. */
  path: RulePath;
  /** The slot's field — the leaf's field, or the aggregate's column — the key a
   *  renderer looks decor up by. */
  field?: string;
  /** The field's label in the slot's own scope — what names the control. */
  label?: string;
  variable: Variable;
  /** `variable.options`, labeled through the field's `values` where a label exists. */
  options?: { value: unknown; label: string }[];
  /** The live control: a leaf's {@link ValueControl}, or an aggregate rule's
   *  threshold control ({@link AggregateControl.value}). */
  value: ValueControl | AggregateControl['value'];
};

export type FacetModeControl = {
  value: 'faceted' | 'raw';
  set: (mode: 'faceted' | 'raw') => void;
};

/**
 * The aggregate control of an {@link ArrayNode} — present instead of `arrayOperator` when the node
 * is an `AggregateRule`: a reduction of the list's elements (`sum`, `avg`) or the values its
 * window picks (`pick`), compared. The elements are narrowed by the shared `condition`
 * sub-builder, and ordered and cut by the window, where {@link ArrayNode} offers them.
 */
export type AggregateControl = {
  /** A mode an aggregate rule compares, of json-rules' `AGGREGATE_MODES`. Element *count* is not
   *  a mode: it is the {@link ArrayNode.count} control on a `count` operator. */
  mode: AggregateMode;
  /** Switch the mode. A column the new mode does not read, and a comparison it does not take,
   *  are dropped with it. */
  setMode: (mode: AggregateMode) => void;
  /** The modes every declared target runs (json-rules `validateRule`: `pick` is `check()` only),
   *  and the authored one. */
  modeOptions: PickOption<AggregateMode>[];
  /** Picker over the RELATED model's columns the mode reads (json-rules `aggregateModesForKind`,
   *  which includes `Json` for `sum` / `avg`), and the one the rule names where it is not among
   *  them. For `sum` / `avg`, each column but that one carries `compilesToPrisma`, and
   *  `compilesToPrisma` here is the selected column's (`false` = a `Json` one, not compiled by
   *  `toPrisma()`); absent for `pick`. */
  field: {
    value?: string;
    options: PickOption[];
    set: (name: string) => void;
    /** False when no column is selected or the mode does not read it. */
    valid: boolean;
    /** False when the selected `sum` / `avg` column does not compile to Prisma (e.g. a `Json`
     *  column — supported by `check()` and `toSql()`). Absent for `pick`. */
    compilesToPrisma?: boolean;
  };
  /** The comparison, of json-rules `getAggregateOperators` for the mode: a pick of one value
   *  (`take: 1`) compares as a field does, a pick of several takes membership only. */
  operator: OperatorControl;
  /** What the aggregate is compared with, as a leaf's value control carries it. `kind` is what it
   *  compares as (json-rules `aggregateResultType`, falling back to `Float` while `sum` / `avg`
   *  has no column selected); `options` are a picked column's allowed values, and `valid` is false
   *  outside them; a list pick's `shape` is one member (`scalar`). */
  value: Pick<
    ValueControl,
    'current' | 'shape' | 'kind' | 'options' | 'valid' | 'set' | keyof ValueInputControl
  >;
};

/** An aggregate or array rule's ordered selection: order, then skip, then take. */
export type WindowControl = ReturnType<typeof buildSortControl> & {
  take?: number;
  setTake: (n: number | undefined) => void;
  skip?: number;
  setSkip: (n: number | undefined) => void;
};
