import type {
  ArrayOperator,
  Condition,
  DateExpr,
  FieldKind,
  RuleValue,
} from '@inixiative/json-rules';
import type { Decor, DecorationLabels } from '../decor';

/** A field whose value the user picks from a dropdown of its own, above the rows. */
export type FacetSelector = {
  field: string;
  label?: string;
  anyLabel?: string;
};

/** Which element column a facet's rows compare, by the type of the option picked in a selector:
 *  `keyBy` is the axis of the selector field's `groupBy` that holds the type, and `types` names the
 *  column for each (`{ number: 'valueNumber', date: 'valueDate' }`). With no one option picked, or a
 *  type not listed, it is the facet path's own column. */
export type FacetTypedValue = {
  keyBy: string;
  types: Record<string, string>;
};

/**
 * A named entry in the builder's picker. It changes what is offered and shown, never the rule: what
 * it writes is what the engine runs, and a saved rule that is one of the facets shows as it.
 *
 * With a `path`, dotted from the scope it is offered at, it is one of:
 *  - a **leaf**, a value reached through to-one relations: `{ field: path }`;
 *  - a **branch**, a to-one relation: a group of rules on that relation's fields;
 *  - a **collection**, once the path crosses a list: an array rule, since an operator on a value
 *    behind a list would misread it.
 *
 * With a `condition`, it is a **preset**: a whole rule under one name, with nothing to edit but the
 * values it leaves to the user as a {@link Variable}.
 */
export type Facet = {
  path?: string;
  /** The clauses that make a rule this facet, fixed and hidden: `key = 'nps'` makes a list of custom
   *  fields the one field "NPS". A collection's name the fields of the elements, and a branch's
   *  name them by their path (`account.tier`), as its rows and selectors do. */
  where?: Condition;
  /** The operator a new rule starts with at each list the path crosses, `any` for one not given. */
  defaultWhere?: ArrayOperator[];
  /** The kind of a collection's value column, where the column itself is untyped. */
  kind?: FieldKind;
  /** The dropdowns above the rows. For a branch, or a path over one list. */
  selectors?: FacetSelector[];
  /** For a path over one list, ending on it or on a column of its own elements, with selectors. */
  typedValue?: FacetTypedValue;
  /** Makes the facet a preset, whose path and what goes with one are not read. */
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

/** A `Condition` in which a rule may carry `variable` instead of its value source. It is a rule only
 *  once {@link presetSeed} has filled those in. */
export type FacetCondition = Templated<Condition>;

/** A value a preset leaves to the user. What it is called, and the values its field allows, come
 *  from the field and the lens. */
export type Variable = {
  /** What it starts as: a literal, never a `bind` or a `path`. Without one the rule starts blank, and
   *  is not valid until it is filled. */
  default?: RuleValue | DateExpr;
  /** The values to choose from, each one the lens allows. A saved value outside them still shows. */
  options?: (RuleValue | DateExpr)[];
  /** Bounds for a renderer's number input. Nothing here holds a value to them. */
  range?: { min?: number; max?: number; step?: number };
};

/** How a lens is presented: the facets offered, and the labels of its models and fields. It never
 *  changes what the lens admits or what the engine runs. Check one with {@link validateDecoration}. */
export type Decoration = {
  facets: Facet[];
  /** A model's own facets, by `map:Model` or `Model` (`map:Model` wins), offered in the `condition`
   *  of an array rule over that model, and nowhere else. */
  models?: Record<string, Facet[]>;
  labels?: DecorationLabels;
};
