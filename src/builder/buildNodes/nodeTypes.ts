import type { RulePath } from '../../core/tree';
import type { FacetSelector } from '../../schema/decoration';
import type {
  AggregateControl,
  FacetModeControl,
  FieldControl,
  HoistBadge,
  OperatorControl,
  PickOption,
  ScopeOption,
  ValueControl,
  VariableControl,
  WindowControl,
} from './controls';

export type LeafNode = {
  kind: 'leaf';
  id: string;
  path: RulePath;
  depth: number;
  /** A field comparison (`field`) or a raw `true`/`false` literal (`boolean`). */
  leafKind: 'field' | 'boolean';
  /** Flip the leaf between a field comparison and a true/false literal. */
  setLeafKind: (k: 'field' | 'boolean') => void;
  /** Present when `leafKind === 'boolean'` — the literal value. */
  literal?: { value: boolean; set: (v: boolean) => void; options: PickOption[] };
  /** Present when `leafKind === 'field'`. */
  field?: FieldControl;
  operator?: OperatorControl;
  value?: ValueControl;
  /** Set when this leaf is a hoisted alias (a {@link Decoration} leaf facet) — a
   *  renderer shows the entry's label/icon instead of the raw path. */
  hoist?: HoistBadge;
  /** Set when this node is a **preset** alias — a renderer shows only the name; the
   *  whole condition is opaque, with no field/operator/value pickers. */
  atomic?: boolean;
  /** On an atomic node: one control per variable slot of the preset (empty for a
   *  plain preset). See {@link VariableControl}. */
  variables?: VariableControl[];
  /** Enclosing array-element scopes a `$`-prefixed `field` may name, nearest first
   *  (`$$.` is the element this leaf's array sits in). Absent at the root. */
  scopes?: ScopeOption[];
  /** The lens admits the rule (`validateRuleInLens`), its value is in the field's allowed set
   *  ({@link ValueControl.valid}), every target runs it (json-rules `validateRule`), and nothing in
   *  it breaks `positive`. */
  valid: boolean;
  remove: () => void;
};

export type GroupNode = {
  kind: 'group';
  id: string;
  path: RulePath;
  depth: number;
  operator: {
    value: 'all' | 'any';
    set: (op: 'all' | 'any') => void;
    options: PickOption<'all' | 'any'>[];
  };
  children: BuilderNode[];
  /** True when this group is an authored empty group (`all: []` → always matches, `any: []` →
   *  never matches) that a UI should warn on. False on non-empty groups, on absent/invalid
   *  sub-condition placeholders, and on canonical faceted groups whose hidden identity rows
   *  still apply (an empty `any` tail on a facet still warns because it forces `false`). */
  warnWhenEmpty: boolean;
  addRule: () => void;
  addGroup: () => void;
  canAddGroup: boolean;
  /** A display name for the group's model — the retagged **root/anchor** (from
   *  `labels.models`) at the top level, or a branch facet's label. A renderer may
   *  show it as a header. */
  label?: string;
  /** Set when this group is a hoisted **branch** facet (a to-one relation surfaced
   *  as a scoped group) — its field picker is scoped to the related model and a
   *  renderer shows the entry's name. */
  hoist?: HoistBadge;
  /** Set when this group is a **preset** alias — a renderer shows only the name;
   *  the whole condition is opaque, with no pickers or add-rule. */
  atomic?: boolean;
  /** On an atomic group: one control per variable slot of the preset. */
  variables?: VariableControl[];
  /** Present when a facet governs this node or a detach is active. `raw` suspends
   *  recognition for the session — the hoist drops and the identity rows render
   *  as plain editable children. Session-only: the `__facetId` meta backing it is
   *  stripped before `value` emits, so a saved rule always reloads faceted. */
  facetMode?: FacetModeControl;
  /** The matched branch facet's declared inner selector rows (mirrors
   *  {@link ArrayNode.selectors}). */
  selectors?: FacetSelector[];
  /** The canonical selector clauses hoisted out of the rows surface (mirrors
   *  {@link ArrayNode.selectorClauses}); absent when the group isn't canonical. */
  selectorClauses?: BuilderNode[];
  /** Create/replace (value) or remove (`null`) the clause for a declared selector
   *  field — writes into the top of the group itself, where branch identity
   *  lives, preserving the canonical shape and the rows group's operator. */
  setSelectorClause?: (field: string, value: unknown | null) => void;
  remove?: () => void;
};

/**
 * A list/relation field rule: a predicate / count / presence over the field's
 * elements. `condition` (predicate, count or aggregate) and `filter` (window: keep elements
 * matching it first) are nested sub-builders scoped to the *related* model's
 * surface — author them like any other group.
 */

export type ArrayNode = {
  kind: 'array';
  id: string;
  path: RulePath;
  depth: number;
  field: FieldControl;
  /** Present for element rules (presence/count/predicate); absent on an aggregate
   *  node, which carries {@link ArrayNode.aggregate} instead. */
  arrayOperator?: {
    value?: string;
    options: PickOption[];
    set: (op: string) => void;
    /** Editable but hidden by default — a hoisted collection ships a sensible
     *  default (`any`); a renderer reveals this control behind an "advanced"
     *  affordance rather than showing it inline. */
    hidden?: boolean;
  };
  /** Present instead of `arrayOperator` when this is an `AggregateRule`. */
  aggregate?: AggregateControl;
  /** Set when this array node is a hoisted alias (a {@link Decoration} facet) — a
   *  renderer collapses it to the named field. */
  hoist?: HoistBadge;
  /** Set when this node is a **preset** alias — a renderer shows only the name; the
   *  whole condition is opaque, with no pickers. */
  atomic?: boolean;
  /** On an atomic node: one control per variable slot of the preset. */
  variables?: VariableControl[];
  /** Present when a facet governs this node or a detach is active — see
   *  {@link GroupNode.facetMode}. */
  facetMode?: FacetModeControl;
  /** The matched facet's declared inner selector rows (e.g. the field picker
   *  inside a source container) — a renderer draws these generically instead of
   *  hardcoding field paths. */
  selectors?: FacetSelector[];
  /** The canonical selector clauses (at most one per declared selector field),
   *  hoisted OUT of `condition` so the rows toggle can never absorb them. A
   *  renderer's selector dropdowns read and edit through these nodes — usually a
   *  leaf, but a complex selector (an internal OR block, "question is Q1 or Q2")
   *  surfaces as its own group. Absent when the node isn't in the shape a load puts
   *  a facet in, as a rule put together by hand need not be. */
  selectorClauses?: BuilderNode[];
  /** Create/replace (value) or remove (`null`) the clause for a declared selector
   *  field, preserving the canonical shape and the rows group's operator — a new
   *  clause conjoins ABOVE the rows group, never inside it. */
  setSelectorClause?: (field: string, value: unknown | null) => void;
  /** The related model the elements belong to (present for relation lists). */
  relation?: { mapName: string; modelName: string };
  /** Count operators (atLeast/atMost/exactly) → a numeric threshold. */
  count?: { value?: number; set: (n: number | undefined) => void };
  /** Predicate (all/any/none) and count (required), aggregate (optional) → a sub-condition over
   *  the elements. An aggregate's is absent where a target refuses one and the rule has none. */
  condition?: GroupNode;
  /** Window filter: restrict the elements before the operator applies. Offered where every
   *  target takes a filter (json-rules `validateRule`), and shown where one refuses the
   *  authored window, to be dropped. */
  filter?: GroupNode;
  /** Drop the filter sub-condition entirely. */
  removeFilter?: () => void;
  /** The rest of the window (json-rules `orderBy` → `skip` → `take`), offered where `filter`
   *  is: the related model's columns to order by, and how many elements to skip and keep. */
  window?: WindowControl;
  /** Enclosing array-element scopes a `$`-prefixed `field` may name, nearest first —
   *  a prefixed list field iterates an ancestor's collection. Absent at the root. */
  scopes?: ScopeOption[];
  /** The lens admits the rule and all inside it (`validateRuleInLens`), every target runs it
   *  (json-rules `validateRule`), nothing in it breaks `positive`, and an aggregate's column and
   *  value are valid. */
  valid: boolean;
  remove: () => void;
};

/** An implication: `then` must hold where `if` does, and `else` (when present) where it doesn't.
 *  Each slot is an ordinary node at the `if` / `then` / `else` path segment. */
export type IfNode = {
  kind: 'if';
  id: string;
  path: RulePath;
  depth: number;
  if: BuilderNode;
  then: BuilderNode;
  else?: BuilderNode;
  /** Add an `else` (a blank group), or drop it. */
  addElse?: () => void;
  removeElse?: () => void;
  /** Set when this node is a **preset**, as they are on an {@link ArrayNode}. */
  hoist?: HoistBadge;
  atomic?: boolean;
  variables?: VariableControl[];
  facetMode?: FacetModeControl;
  /** Gated as the whole implication, in situ. */
  valid: boolean;
  remove: () => void;
};

export type BuilderNode = GroupNode | LeafNode | ArrayNode | IfNode;
