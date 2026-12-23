import {
  AGGREGATE_MODES,
  type AggregateMode,
  aggregateModesForKind,
  aggregateResultType,
  type Condition,
  FieldKind,
  getAggregateOperators,
  isCompiledAggregateMode,
  NUMERIC_KINDS,
  picksOne,
  type RuleTarget,
  readScopeRef,
  type ValidationIssue,
  type ValueShape,
  validateRule,
  validateRuleInLens,
  type WindowFields,
} from '@inixiative/json-rules';
import { isRedundantOptionalSubCondition, stripMeta, switchGroupOperator } from '../core/decorate';
import {
  addRule,
  asGroupRoot,
  getNode,
  groupChildren,
  groupOperator,
  isIssuePathAtOrUnder,
  type RulePath,
  removeNode,
  setNode,
} from '../core/tree';
import { AGGREGATE_MODE_LABELS } from '../schema/aggregateModeLabels';
import { CONTROL_LABELS, type ControlLabels } from '../schema/controlLabels';
import { modelDecor } from '../schema/decor';
import {
  consumedTopFields,
  type Decoration,
  describeFacets,
  type Facet,
  type FacetCondition,
  type FacetSelector,
  facetBranchScope,
  facetElementLeaf,
  facetId,
  isPreset,
  leadingIdentityCount,
  leadingWhereCount,
  matchFacet,
  retargetTypedValueRows,
  scopedDecoration,
  selectorsApply,
  surfaceOptionsWithLabels,
  typedValueFieldFor,
  type Variable,
  variableSlots,
  writeSelectorClause,
} from '../schema/decoration';
import { OPERATOR_LABELS } from '../schema/operatorLabels';
import type { BuilderField, LensView, SurfaceOptions, ViewAt } from '../schema/surface';
import {
  describeScopeFields,
  genericOperators,
  knownValueShape,
  listRelationScopeAt,
  operandClass,
  schemaOf,
  viewAt,
  viewRoot,
  visitOf,
} from '../schema/surface';
import { buildSortControl } from './buildSortControl';
import { buildValueInputControl, type ValueInputControl } from './buildValueInputControl';
import { labelledOptions } from './labelledOptions';
import {
  defaultRule,
  isAggregateNode,
  isArrayNode,
  isGroupNode,
  isIfNode,
  ruleForField,
} from './nodes';

export type PickOption<TValue extends string = string> = {
  value: TValue;
  label: string;
  icon?: string;
  groups?: string[];
  /** Set on a compiled-mode (`sum`/`avg`) aggregate target option: `false` marks a `Json` field,
   *  which `check()` and `toSql()` aggregate but `toPrisma()` cannot compile. */
  compilesToPrisma?: boolean;
};

/** One element scope a `$`-prefixed ref may name: its prefix (`$.`, `$$.`, …), the
 *  model's display label, and the fields pickable there, each option's `value`
 *  already prefixed so it can be handed straight to `field.set` / `path.set`. */
export type ScopeOption = { prefix: string; label: string; options: PickOption[] };

export type FieldControl = {
  value?: string;
  options: PickOption[];
  set: (name: string) => void;
  /** False when the selected field does not resolve in the (narrowed) surface. */
  valid: boolean;
  /** The selected base field is a `Json` column → a freeform sub-path may be appended. */
  acceptsSubPath?: boolean;
  /** The current JSON sub-path (the segment after the base field), if any. */
  subPath?: string;
  /** Set the freeform sub-path; composes `base[.sub]` into the rule's `field`. */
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
   *  (json-rules 3.4) — the outermost scope, offered here under its prefix. `options` keeps an authored path outside those groups visible. */
  path?: { value?: string; set: (p: string) => void; options: PickOption[]; scopes: ScopeOption[] };
  /** Present in 'bind' mode — the binding name resolved at execution time. */
  bind?: { value?: string; set: (name: string) => void };
};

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
  /** Gated against the allowed value set (sourced/enum) via validateRuleInLens, and runnable
   *  on every target (json-rules `validateRule` with the lens's schema). */
  valid: boolean;
  remove: () => void;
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
  /** The slot's field — the leaf's field, or the aggregate target — the key a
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
   *  recognition for the session — hoist/lock drop and the identity rows render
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

export type FacetModeControl = {
  value: 'faceted' | 'raw';
  set: (mode: 'faceted' | 'raw') => void;
};

/**
 * A list/relation field rule: a predicate / count / presence over the field's
 * elements. `condition` (predicate + count) and `filter` (window: keep elements
 * matching it first) are nested sub-builders scoped to the *related* model's
 * surface — author them like any other group.
 */
/**
 * The aggregate facet of an {@link ArrayNode} — present instead of `arrayOperator` when the node
 * is an `AggregateRule`: a reduction of the list's elements (`sum`, `avg`) or the values its
 * window picks (`pick`), compared. The elements are narrowed by the shared `condition`
 * sub-builder, and ordered and cut by the window where every target takes one.
 */
export type AggregateControl = {
  /** A mode an aggregate rule compares, of json-rules' `AGGREGATE_MODES`. Element *count* is not
   *  a mode: it is the {@link ArrayNode.count} facet on a `count` operator. */
  mode: AggregateMode;
  /** Switch the mode. A column the new mode does not read, and a comparison it does not take,
   *  are dropped with it. */
  setMode: (mode: AggregateMode) => void;
  /** The modes every declared target runs (json-rules `validateRule`: `pick` is `check()` only),
   *  and the authored one. */
  modeOptions: PickOption<AggregateMode>[];
  /** Picker over the RELATED model's columns the mode reads (json-rules `aggregateModesForKind`,
   *  which includes `Json` for `sum` / `avg`). For `sum` / `avg`, each option carries
   *  `compilesToPrisma` and `compilesToPrisma` here reflects the currently-selected target
   *  (`false` = a `Json` target, not compiled by `toPrisma()`); absent for `pick`. */
  field: {
    value?: string;
    options: PickOption[];
    set: (name: string) => void;
    /** False when the selected target is missing or the mode does not read it. */
    valid: boolean;
    /** False when the selected `sum` / `avg` target does not compile to Prisma (e.g. a `Json`
     *  column — supported by `check()` and `toSql()`). Absent for `pick`. */
    compilesToPrisma?: boolean;
  };
  /** The comparison, of json-rules `getAggregateOperators` for the mode: a pick of one value
   *  (`take: 1`) compares as a field does, a pick of several takes membership only. */
  operator: OperatorControl;
  /** What the aggregate is compared with, as a leaf's value control carries it. `kind` is what it
   *  compares as (json-rules `aggregateResultType`, falling back to `Float` while `sum` / `avg`
   *  has no column selected); `options` are a picked column's allowed values; a list pick's
   *  `shape` is one member (`scalar`). */
  value: Pick<
    ValueControl,
    'current' | 'shape' | 'kind' | 'options' | 'set' | keyof ValueInputControl
  >;
};

/** An aggregate or array rule's ordered selection: order, then skip, then take. */
export type WindowControl = ReturnType<typeof buildSortControl> & {
  take?: number;
  setTake: (n: number | undefined) => void;
  skip?: number;
  setSkip: (n: number | undefined) => void;
};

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
  /** Present when a facet governs (or could govern) this node — see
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
   *  surfaces as its own group. Absent when the node isn't in canonical shape (a
   *  legacy flat tree keeps its clause inside `condition` until ingest
   *  normalizes it). */
  selectorClauses?: BuilderNode[];
  /** Create/replace (value) or remove (`null`) the clause for a declared selector
   *  field, preserving the canonical shape and the rows group's operator — a new
   *  clause conjoins ABOVE the rows group, never inside it. */
  setSelectorClause?: (field: string, value: unknown | null) => void;
  /** The related model the elements belong to (present for relation lists). */
  relation?: { mapName: string; modelName: string };
  /** Count operators (atLeast/atMost/exactly) → a numeric threshold. */
  count?: { value?: number; set: (n: number | undefined) => void };
  /** Predicate (all/any/none, required) + count (optional) → a sub-condition over the elements. */
  condition?: GroupNode;
  /** Window filter: restrict the elements before the operator applies. On an aggregate,
   *  offered where every target takes a window (json-rules `validateRule`) or one is
   *  already authored. */
  filter?: GroupNode;
  /** Drop the filter sub-condition entirely. */
  removeFilter?: () => void;
  /** The rest of the window (json-rules `orderBy` → `skip` → `take`), offered where `filter`
   *  is: the related model's columns to order by, and how many elements to skip and keep. */
  window?: WindowControl;
  /** Enclosing array-element scopes a `$`-prefixed `field` may name, nearest first —
   *  a prefixed list field iterates an ancestor's collection. Absent at the root. */
  scopes?: ScopeOption[];
  /** Gated via validateRuleInLens (validates field + nested condition) and json-rules
   *  `validateRule` on every target. */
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
  /** Gated as the whole implication, in situ. */
  valid: boolean;
  remove: () => void;
};

export type BuilderNode = GroupNode | LeafNode | ArrayNode | IfNode;

type Rec = Record<string, unknown>;

const controlLabelsOf = (surfaceOpts: SurfaceOptions): ControlLabels => {
  const overrides = surfaceOpts.controlLabels ?? {};
  return {
    groupOperator: { ...CONTROL_LABELS.groupOperator, ...overrides.groupOperator },
    valueMode: { ...CONTROL_LABELS.valueMode, ...overrides.valueMode },
    dateForm: { ...CONTROL_LABELS.dateForm, ...overrides.dateForm },
    dateReference: { ...CONTROL_LABELS.dateReference, ...overrides.dateReference },
    rollingUnit: { ...CONTROL_LABELS.rollingUnit, ...overrides.rollingUnit },
    periodUnit: { ...CONTROL_LABELS.periodUnit, ...overrides.periodUnit },
    sortDirection: { ...CONTROL_LABELS.sortDirection, ...overrides.sortDirection },
    literal: { ...CONTROL_LABELS.literal, ...overrides.literal },
    boolean: { ...CONTROL_LABELS.boolean, ...overrides.boolean },
  };
};

const operatorLabel = (operator: string, ctx: Ctx): string =>
  ctx.surfaceOpts.operatorLabels?.[operator as keyof typeof OPERATOR_LABELS] ??
  OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ??
  operator;
type Ctx = {
  root: Condition;
  maxDepth: number;
  commit: (c: Condition) => void;
  /** The view, constant across the tree: every node is gated in situ against its
   *  narrowed lens (`view.lens`), never against a projected surface. */
  view: LensView;
  decoration?: Decoration;
  surfaceOpts: SurfaceOptions;
  /** {@link CONTROL_LABELS} under the caller's `controlLabels`, merged once per build. */
  controlLabels: ControlLabels;
  /** The schema `validateRule` compiles each target against — the lens root. */
  schema: ReturnType<typeof schemaOf>;
  /** Under `positive`: json-rules' refusals of the whole root, each at its path. A comparison
   *  is positive by what is conjoined with it (an `exists` beside a match, a row key beside a
   *  null check), so a leaf is judged in the rule, not alone. Absent inside an array rule's
   *  sub-builder, whose leaves are judged alone. */
  positiveIssues?: ValidationIssue[];
};
/** What a node sees: the visit it sits on + its selectable fields. On descent into an
 *  array node's elements, this swaps to the relation's own visit (the fields the lens
 *  shows on that path); the scopes it descended through stay reachable as `ancestors`
 *  (root first), and `via` names the array field that opened this scope. */
type Scope = {
  at: ViewAt;
  fields: BuilderField[];
  decoration?: Decoration;
  ancestors: Scope[];
  via?: string;
};

type Located = { frame: Scope; name: string; prefix: string };

/** Where a (possibly `$`-prefixed) field name resolves: the scope it names and the
 *  name within it. Undefined when the prefix reaches past the root. */
const locate = (name: string, scope: Scope): Located | undefined => {
  const target = readScopeRef(name, [...scope.ancestors, scope]);
  if ('outOfBounds' in target) return undefined;
  return {
    frame: target.scope,
    name: target.path,
    prefix: name.slice(0, name.length - target.path.length),
  };
};

/** The node as the engine will meet it: wrapped in the array rules that descended
 *  to this scope, so the lens gate resolves scope refs against the same stack. */
const enclose = (scope: Scope, node: Condition): Condition => {
  let out = node;
  for (let s: Scope | undefined = scope; s?.via; s = s.ancestors[s.ancestors.length - 1]) {
    out = { field: s.via, arrayOperator: 'any', condition: out } as Condition;
  }
  return out;
};

const targetsOf = (ctx: Ctx): RuleTarget[] =>
  ctx.surfaceOpts.targets?.length ? ctx.surfaceOpts.targets : ['check'];

/** json-rules' own refusals of a node, as the engine meets it, on each of the builder's targets. */
const targetIssues = (
  scope: Scope,
  node: Condition,
  ctx: Ctx,
  positive = ctx.surfaceOpts.positive,
): ValidationIssue[] =>
  targetsOf(ctx).flatMap(
    (target) =>
      validateRule(stripMeta(enclose(scope, node)), {
        target,
        ...ctx.schema,
        ...(positive ? { positive } : {}),
        ...(positive && ctx.surfaceOpts.rowKey ? { rowKey: ctx.surfaceOpts.rowKey } : {}),
      }).errors,
  );

// The path json-rules reports a node's issues at: `$`, then `.all[i]` / `.any[i]` through groups
// and the key through an implication or an array rule's sub-condition.
const issuePathOf = (root: Condition, path: RulePath): string => {
  let at = '$';
  for (let d = 0; d < path.length; d++) {
    const segment = path[d];
    if (typeof segment !== 'number') {
      at += `.${segment}`;
      continue;
    }
    const parent = getNode(root, path.slice(0, d));
    at += `.${parent !== undefined ? (groupOperator(parent) ?? 'all') : 'all'}[${segment}]`;
  }
  return at;
};

/** A leaf's refusals: on each target alone, and under `positive` the whole rule's at its path. */
const leafIssues = (scope: Scope, node: Condition, path: RulePath, ctx: Ctx): ValidationIssue[] => {
  if (ctx.positiveIssues === undefined) return targetIssues(scope, node, ctx);
  const at = issuePathOf(ctx.root, path);
  return [
    ...targetIssues(scope, node, ctx, false),
    ...ctx.positiveIssues.filter((issue) => isIssuePathAtOrUnder(issue.path, at)),
  ];
};

const rootLabel = (scope: Scope, ctx: Ctx): string | undefined => {
  const visit = visitOf(scope.at);
  return visit ? modelDecor(ctx.surfaceOpts.labels, visit.mapName, visit.model).label : undefined;
};

const scopeLabel = (scope: Scope, ctx: Ctx): string =>
  rootLabel(scope, ctx) ?? visitOf(scope.at)?.model ?? scope.at.at;

const hoistBadge = (
  facet: Facet | undefined,
  scopeFields: BuilderField[],
  fallbackLabel: string,
  fallbackField?: BuilderField,
): HoistBadge | undefined => {
  if (!facet) return undefined;
  const id = facetId(facet);
  const needsDecor = !isPreset(facet) && (facet.label === undefined || facet.icon === undefined);
  const decorField = needsDecor
    ? (scopeFields.find((f) => f.name === id) ?? fallbackField)
    : undefined;
  return {
    id,
    label: facet.label ?? decorField?.label ?? fallbackLabel,
    icon: facet.icon ?? decorField?.icon,
  };
};

const prefixedOptions = (fields: BuilderField[], prefix: string): PickOption[] =>
  fields.map((f) => ({ value: `${prefix}${f.name}`, label: f.label, icon: f.icon }));

/** Enclosing scopes a prefixed `field` may name, nearest first. A hoisted facet
 *  seeds a whole bare-field node, so it is never offered under a prefix. */
const enclosingScopes = (scope: Scope, ctx: Ctx): ScopeOption[] | undefined => {
  if (scope.ancestors.length === 0) return undefined;
  return [...scope.ancestors].reverse().map((frame, i) => {
    const prefix = `${'$'.repeat(i + 2)}.`;
    const fields = selectableFields(frame.fields).filter((f) => !f.seed);
    return { prefix, label: scopeLabel(frame, ctx), options: prefixedOptions(fields, prefix) };
  });
};

/** The declared type a field carries in its frame's visit (an enum's type name). */
const entryType = (frame: Scope, name: string): string | undefined => {
  const visit = visitOf(frame.at);
  return visit && Object.hasOwn(visit.fields, name) ? visit.fields[name].type : undefined;
};

/** Value locations a `path` may name — the current row as `$.`, then each enclosing
 *  scope. A path names a value, so relations and lists are not offered; a ref is offered
 *  only where it is the field's own type (an enum: its own enum) and every target takes the
 *  comparison (json-rules `validateRule` — toPrisma reaches only the current row's
 *  columns). A scope with nothing to offer is left out. */
const pathChoices = (
  scope: Scope,
  ctx: Ctx,
  rec: Rec,
  field: { frame: Scope; name: string; kind: FieldKind } | undefined,
) => {
  const { value: _v, bind: _b, ...rule } = rec;
  const fits = (frame: Scope, f: BuilderField, ref: string): boolean => {
    if (field) {
      if (f.kind !== field.kind) return false;
      if (f.kind === 'Enum' && entryType(frame, f.name) !== entryType(field.frame, field.name))
        return false;
    }
    return !targetIssues(scope, { ...rule, path: ref } as Condition, ctx).some((issue) =>
      issue.path.endsWith('.path'),
    );
  };
  const scopes = [scope, ...[...scope.ancestors].reverse()]
    .map((frame, i) => {
      const prefix = `${'$'.repeat(i + 1)}.`;
      const fields = frame.fields.filter(
        (f) =>
          f.selectable !== false &&
          !f.relation &&
          !f.isList &&
          !f.seed &&
          fits(frame, f, `${prefix}${f.name}`),
      );
      return { prefix, label: scopeLabel(frame, ctx), options: prefixedOptions(fields, prefix) };
    })
    .filter((s) => s.options.length > 0);
  const value = rec.path as string | undefined;
  const options: PickOption[] = [];
  if (value && !scopes.some((group) => group.options.some((option) => option.value === value))) {
    options.push({ value, label: value });
  }
  return { value, scopes, options };
};

/**
 * Author-time partition pin. A grouped field (surface `groupBy` axes) narrows its
 * options — AND its `enumValues`, so validity gates on the partition — to the
 * slice selected by conjoined sibling clauses on its axes. Only an `all` block
 * pins (an `any` sibling is not conjunctive); `equals` pins one key, `in` a
 * union, several clauses on one axis intersect; bind/path/unset never pin. The
 * pin derives FROM the semantic clauses, so the picker cannot promise a narrower
 * vocabulary than the rule enforces.
 */
const axisSiblings = (root: Condition, path: RulePath): Condition[] => {
  const out: Condition[] = [];
  for (let d = path.length - 1; d >= 0; d--) {
    const parent = getNode(root, path.slice(0, d));
    const op = parent !== undefined ? groupOperator(parent) : undefined;
    if (!op || parent === undefined) break;
    // An `any` parent's own children are disjuncts — they never pin. But clauses
    // conjoined ABOVE the disjunction hold on every branch (e.g. a facet's locked
    // where over a nested any-group), so the walk continues through it.
    if (op === 'all') out.push(...(groupChildren(parent) ?? []).filter((_, i) => i !== path[d]));
  }
  return out;
};

const pinField = (
  field: BuilderField | undefined,
  siblings: Condition[],
): BuilderField | undefined => {
  if (!field?.groupBy || !field.options) return field;
  const constraints = new Map<number, Set<string>>();
  for (const sibling of siblings) {
    if (typeof sibling !== 'object' || sibling === null) continue;
    const r = sibling as { field?: string; operator?: string; value?: unknown };
    const axis = r.field === undefined ? -1 : field.groupBy.indexOf(r.field);
    if (axis < 0 || r.value === undefined || r.value === '') continue;
    const clause =
      r.operator === 'equals'
        ? new Set([String(r.value)])
        : r.operator === 'in' && Array.isArray(r.value)
          ? new Set(r.value.map(String))
          : undefined;
    if (!clause) continue;
    const prev = constraints.get(axis);
    constraints.set(axis, prev ? new Set([...prev].filter((k) => clause.has(k))) : clause);
  }
  if (constraints.size === 0) return field;
  const options = field.options.filter(
    (o) =>
      o.groups !== undefined &&
      [...constraints].every(([i, keys]) => o.groups?.[i] !== undefined && keys.has(o.groups[i])),
  );
  return { ...field, options, enumValues: options.map((o) => o.value) };
};

type ArrayCat = 'presence' | 'count' | 'predicate';
const arrayCat = (op: string | undefined): ArrayCat => {
  const shape = op === undefined ? undefined : knownValueShape(op, 'array');
  return shape === 'count' || shape === 'predicate' ? shape : 'presence';
};

// One window key set, or dropped when undefined, leaving the rest of the rule as it is.
const withWindowKey = (rec: Rec, key: 'orderBy' | 'take' | 'skip', value: unknown): Condition => {
  const { [key]: _drop, ...rest } = rec;
  return (value === undefined ? rest : { ...rest, [key]: value }) as Condition;
};

/** The built descriptor at a slot `path` (paths address the builder's own shape —
 *  {@link normalizeGroups}). */
const descend = (built: BuilderNode, path: RulePath): BuilderNode | undefined => {
  let b: BuilderNode | undefined = built;
  for (const seg of path) {
    if (!b) return undefined;
    if (typeof seg === 'number') b = b.kind === 'group' ? b.children[seg] : undefined;
    else if (seg === 'condition' || seg === 'filter') b = b.kind === 'array' ? b[seg] : undefined;
    else b = b.kind === 'if' ? b[seg] : undefined;
  }
  return b;
};

/** One control per variable slot of the preset governing an atomic node: the
 *  slot's own value control, found in the already-built subtree by the slot's
 *  path — never re-derived from the catalog. */
const presetVariables = (facet: Facet, built: BuilderNode): VariableControl[] => {
  const out: VariableControl[] = [];
  for (const slot of variableSlots(facet.condition as FacetCondition)) {
    const target = descend(built, slot.path);
    const value =
      target?.kind === 'leaf'
        ? target.value
        : target?.kind === 'array'
          ? target.aggregate?.value
          : undefined;
    if (!target || !value) continue;
    const picker =
      target.kind === 'leaf'
        ? target.field
        : target.kind === 'array'
          ? target.aggregate?.field
          : undefined;
    const field = picker?.value;
    // Prose for an option is whatever the slot's own control already calls that
    // value — the leaf's enum/sourced set carries the resolved value decor.
    const named = target.kind === 'leaf' ? target.value?.options : undefined;
    out.push({
      path: slot.path,
      field,
      label: picker?.options.find((o) => o.value === field)?.label,
      variable: slot.variable,
      options: slot.variable.options?.map((option) => {
        const key = typeof option === 'string' ? option : JSON.stringify(option);
        return { value: option, label: named?.find((o) => o.value === key)?.label ?? key };
      }),
      value,
    });
  }
  return out;
};

/** Scalars, enums, json, and list relations are directly rule-able; a to-one
 *  relation is not (you traverse it via a dotted path or its own array node). */
const selectableFields = (fields: BuilderField[]): BuilderField[] =>
  fields.filter((f) => f.selectable !== false && (f.isList || !f.relation));

const clearSyntheticEmpty = <T extends BuilderNode>(raw: unknown, built: T): T =>
  built.kind === 'group' && !isGroupNode(raw as Condition)
    ? { ...built, warnWhenEmpty: false }
    : built;

const facetWarnWhenEmpty = (inner: GroupNode): boolean =>
  inner.warnWhenEmpty && inner.operator.value === 'any';

const nodeId = (node: Condition, path: RulePath): string => {
  const rec = node as Rec;
  return (rec.__groupId as string) ?? (rec.__id as string) ?? String(path[path.length - 1] ?? 0);
};

// The constrained set a field's value is picked from: its sourced options, else its enum.
const valueOptionsOf = (field: BuilderField | undefined): PickOption[] | undefined =>
  field?.options
    ? field.options.map((o) => ({
        value: o.value,
        label: field.enumLabels?.[o.value] ?? o.label ?? o.value,
        groups: o.groups,
      }))
    : field?.enumValues?.map((v) => ({ value: v, label: field.enumLabels?.[v] ?? v }));

// What an aggregate mode reads of a kind: what json-rules says the mode takes of it.
const modeReadsKind = (kind: FieldKind | undefined, mode: AggregateMode): boolean =>
  kind !== undefined && aggregateModesForKind(kind).includes(mode);

// A column an aggregate mode reads: a non-relation, non-list column of a kind the mode takes.
const modeReadsColumn = (field: BuilderField, mode: AggregateMode): boolean =>
  !field.relation && !field.isList && modeReadsKind(field.kind, mode);

// For compiled aggregate modes (`sum`/`avg`) over a readable column: whether toPrisma compiles it
// (`true` for numeric scalars, `false` for `Json`, `undefined` for `pick` or non-readable columns).
const columnCompilesToPrisma = (field: BuilderField, mode: AggregateMode): boolean | undefined =>
  isCompiledAggregateMode(mode) && modeReadsColumn(field, mode)
    ? aggregateModesForKind(field.kind, { compiled: true }).includes(mode)
    : undefined;

// The kind an aggregate rule's value is compared as: json-rules' aggregateResultType, with a
// Float fallback while a numeric aggregate (`sum` / `avg`) has no column picked yet.
const aggregateComparedKind = (
  mode: AggregateMode,
  elementKind: FieldKind | undefined,
  coerceType: unknown,
): FieldKind | undefined =>
  aggregateResultType(mode, elementKind, {
    coerceType: coerceType as FieldKind | undefined,
  })?.kind ?? (isCompiledAggregateMode(mode) ? FieldKind.Float : undefined);

const aggregateModeOf = (mode: string | undefined): AggregateMode =>
  (AGGREGATE_MODES as readonly string[]).includes(mode ?? '')
    ? (mode as AggregateMode)
    : (AGGREGATE_MODES[0] as AggregateMode);

const buildLeaf = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): LeafNode => {
  const id = nodeId(node, path);
  // A root leaf has no parent array to splice out of — deleting it clears to a blank group.
  const remove = () => ctx.commit(path.length ? removeNode(ctx.root, path) : { all: [] });
  const setLeafKind = (k: 'field' | 'boolean') =>
    ctx.commit(setNode(ctx.root, path, k === 'boolean' ? true : defaultRule(scope.fields)));

  if (typeof node === 'boolean') {
    return {
      kind: 'leaf',
      id,
      path,
      depth,
      leafKind: 'boolean',
      setLeafKind,
      literal: {
        value: node,
        set: (v) => ctx.commit(setNode(ctx.root, path, v)),
        options: labelledOptions(ctx.controlLabels, 'literal'),
      },
      valid: true,
      remove,
    };
  }

  const rec = node as Rec;
  const fieldName = rec.field as string | undefined;
  // Resolve the base field in the scope its prefix names: an exact match, or a Json
  // column carrying a dotted sub-path. An out-of-bounds prefix resolves nothing.
  const located = fieldName === undefined ? undefined : locate(fieldName, scope);
  const frameFields = located?.frame.fields ?? [];
  const localName = located?.name;
  let field = pinField(
    frameFields.find((f) => f.name === localName),
    axisSiblings(ctx.root, path),
  );
  let baseName = fieldName;
  let subPath: string | undefined;
  if (!field && located && localName?.includes('.')) {
    const head = localName.slice(0, localName.indexOf('.'));
    const candidate = frameFields.find((f) => f.name === head);
    if (candidate?.acceptsSubPath) {
      field = candidate;
      baseName = `${located.prefix}${head}`;
      subPath = localName.slice(head.length + 1);
    }
  }
  // A sub-path leaf lands BELOW the Json column's boundary, on a value the column does
  // not declare: its kind is unknown, so the generic operator set stands (the column's
  // own Json operators — isEmpty/exists — describe the column), and its allowed value
  // set gates the column, never what lives under it. Mirrors the lens checker: nothing
  // below the boundary resolves, and the kernel compares the traversed value untyped.
  const declared = subPath === undefined ? field : undefined;
  const operators =
    subPath === undefined
      ? field?.operators
      : genericOperators(ctx.surfaceOpts.targets, ctx.surfaceOpts.positive && 'strict');
  const operator = (rec.dateOperator ?? rec.operator) as string | undefined;
  const family = rec.dateOperator !== undefined ? 'date' : 'field';
  const operatorOptions = operators
    ? [...new Set([...operators.field, ...operators.date])].map((o) => ({
        value: o,
        label: operatorLabel(o, ctx),
      }))
    : [];
  const shape: ValueShape = (operator ? knownValueShape(operator, family) : undefined) ?? 'none';
  const valueOptions = valueOptionsOf(declared);
  const fieldValid = field !== undefined;
  const valueValid = ((): boolean => {
    const allowed = declared?.enumValues;
    if (!allowed) return true;
    const v = rec.value;
    const vals = Array.isArray(v) ? v : [v];
    return vals.every((x) => x == null || typeof x !== 'string' || allowed.includes(x));
  })();
  const setLeafValue = (value: unknown) =>
    ctx.commit(setNode(ctx.root, path, { ...rec, value } as Condition));
  const valueMode: 'value' | 'path' | 'bind' =
    rec.bind !== undefined ? 'bind' : rec.path !== undefined ? 'path' : 'value';
  const leafMatch = scope.decoration ? matchFacet(scope.at, scope.decoration, node) : undefined;
  const leafHoist = hoistBadge(leafMatch, scope.fields, baseName ?? '', declared);

  const leaf: LeafNode = {
    kind: 'leaf',
    id,
    path,
    depth,
    leafKind: 'field',
    setLeafKind,
    field: {
      value: baseName,
      options: selectableFields(scope.fields).map((f) => ({
        value: f.name,
        label: f.label,
        icon: f.icon,
      })),
      set: (name) => {
        const at = locate(name, scope);
        const next = at?.frame.fields.find((f) => f.name === at.name);
        if (next)
          ctx.commit(
            setNode(
              ctx.root,
              path,
              ruleForField({ ...next, name }, rec.__id as string | undefined),
            ),
          );
      },
      valid: fieldValid,
      acceptsSubPath: field?.acceptsSubPath,
      subPath,
      setSubPath: field?.acceptsSubPath
        ? (sub: string) =>
            ctx.commit(
              setNode(ctx.root, path, {
                ...rec,
                field: sub ? `${baseName}.${sub}` : baseName,
              } as Condition),
            )
        : undefined,
    },
    operator: {
      value: operator,
      options: operatorOptions,
      set: (op) => {
        const isDate = operators?.date.includes(op as never) ?? false;
        // The operand follows the operator's class: a no-operand operator
        // (isEmpty/isNotEmpty) must not inherit one — validateRule rejects any value
        // on it — and a scalar ↔ range ↔ list ↔ window switch must not carry the old
        // one (`between` over a bare string is an invalid rule with no visible
        // cause). A same-class switch keeps it, so `equals → greaterThan` and
        // `equals → contains` leave what the user typed alone. An operator the
        // catalog does not know (a persisted legacy rule) has no class: the switch
        // still commits and the operand is left as it is.
        const next = operandClass(op, isDate ? 'date' : 'field');
        const prev = operator === undefined ? undefined : operandClass(operator, family);
        const dropOperand =
          next === 'none' || (prev !== undefined && next !== undefined && prev !== next);
        const { operator: _o, dateOperator: _d, value: v, path: p, bind: b, ...rest } = rec;
        ctx.commit(
          setNode(ctx.root, path, {
            ...rest,
            ...(dropOperand
              ? {}
              : {
                  ...(v !== undefined ? { value: v } : {}),
                  ...(p !== undefined ? { path: p } : {}),
                  ...(b !== undefined ? { bind: b } : {}),
                }),
            [isDate ? 'dateOperator' : 'operator']: op,
          } as Condition),
        );
      },
    },
    value: {
      current: rec.value,
      shape,
      kind: declared?.kind,
      options: valueOptions,
      valid: valueValid,
      set: setLeafValue,
      ...buildValueInputControl({
        current: rec.value,
        shape,
        kind: declared?.kind,
        options: valueOptions,
        set: setLeafValue,
        labels: ctx.controlLabels,
      }),
      mode: valueMode,
      modeOptions: labelledOptions(ctx.controlLabels, 'valueMode'),
      setMode: (m) => {
        if (m === valueMode) return;
        const { value: _v, path: _p, bind: _b, ...rest } = rec;
        const next =
          m === 'path'
            ? { ...rest, path: (rec.path as string) ?? '' }
            : m === 'bind'
              ? { ...rest, bind: (rec.bind as string) ?? '' }
              : { ...rest, value: rec.value ?? '' };
        ctx.commit(setNode(ctx.root, path, next as Condition));
      },
      path:
        valueMode === 'path'
          ? {
              set: (p) => {
                const { value: _v, bind: _b, ...rest } = rec;
                ctx.commit(setNode(ctx.root, path, { ...rest, path: p } as Condition));
              },
              ...pathChoices(
                scope,
                ctx,
                rec,
                declared && located
                  ? { frame: located.frame, name: declared.name, kind: declared.kind }
                  : undefined,
              ),
            }
          : undefined,
      bind:
        valueMode === 'bind'
          ? {
              value: rec.bind as string | undefined,
              set: (name) => {
                const { value: _v, path: _p, ...rest } = rec;
                ctx.commit(setNode(ctx.root, path, { ...rest, bind: name } as Condition));
              },
            }
          : undefined,
    },
    hoist: leafHoist,
    atomic: leafMatch && isPreset(leafMatch) ? true : undefined,
    scopes: enclosingScopes(scope, ctx),
    // The gate, and the value set the visit offers (a sourced field's fetched options, cut
    // to its partition) — the gate knows no fetched set.
    valid:
      valueValid &&
      validateRuleInLens(enclose(scope, node), ctx.view.lens).ok &&
      leafIssues(scope, node, path, ctx).length === 0,
    remove,
  };
  return leaf.atomic && leafMatch ? { ...leaf, variables: presetVariables(leafMatch, leaf) } : leaf;
};

const buildArray = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): ArrayNode => {
  const rec = node as Rec;
  const fieldName = rec.field as string | undefined;
  const located = fieldName === undefined ? undefined : locate(fieldName, scope);
  const field = located?.frame.fields.find((f) => f.name === located.name);
  const op = rec.arrayOperator as string | undefined;
  const cat = arrayCat(op);
  // A dotted list field no picker offers (`account.contracts`, authored outside a branch)
  // still resolves its relation through the visits, so its subtree is built, not hidden.
  const dottedRelationScope =
    !field?.relation && located ? listRelationScopeAt(located.frame.at, located.name) : undefined;
  const rel = field?.relation ?? dottedRelationScope?.target;
  const isAggregate = isAggregateNode(node);
  const agg = (rec.aggregate ?? {}) as { mode?: string; field?: string };
  const aggMode = aggregateModeOf(agg.mode);

  // A hoisted collection facet: recognize the node so it renders as its named
  // entry (fixed leading `where` hidden, operator hidden-editable, leaf retyped).
  // An aggregate rule is never a PATH facet — it has no `arrayOperator`, which the
  // whereless-prefix heuristic would otherwise catch — but it can be a preset
  // (whole-node equality is shape-agnostic), so only presets are offered to it.
  const recognizable = !scope.decoration
    ? undefined
    : isAggregate
      ? { ...scope.decoration, facets: scope.decoration.facets.filter(isPreset) }
      : scope.decoration;
  const matchedFacet = recognizable ? matchFacet(scope.at, recognizable, node) : undefined;
  const overrideLeaf = matchedFacet
    ? facetElementLeaf(scope.at, matchedFacet, ctx.surfaceOpts)
    : undefined;
  // For a facet with `typedValue`, the active value field leads the element
  // fields so a row added to this node compares the value field matching the
  // picked option (or the path's own value field when unpicked/unlisted).
  const activeValueField = matchedFacet
    ? typedValueFieldFor(scope.at, matchedFacet, rec.condition as Condition | undefined)
    : undefined;

  // Elements belong to the related model → author condition/filter against the visit the
  // lens shows at the relation's path: its own columns, and only the relations turned on
  // there (a relation's target is never re-anchored as a bare lens, which turns none on).
  const relAt =
    dottedRelationScope?.at ??
    (located && rel ? viewAt(located.frame.at, located.name) : undefined);
  const relScope: Scope =
    relAt && rel
      ? (() => {
          const relFields = describeScopeFields(relAt, ctx.surfaceOpts);
          const retyped = overrideLeaf
            ? relFields.map((f) => (f.name === overrideLeaf.name ? { ...f, ...overrideLeaf } : f))
            : relFields;
          const relDecoration = scopedDecoration(ctx.decoration, rel.mapName, rel.modelName);
          const ancestors = [...scope.ancestors, scope];
          const promoteActive = (list: BuilderField[]): BuilderField[] =>
            activeValueField
              ? [
                  ...list.filter((f) => f.name === activeValueField),
                  ...list.filter((f) => f.name !== activeValueField),
                ]
              : list;
          if (!relDecoration)
            return { at: relAt, fields: promoteActive(retyped), ancestors, via: fieldName };
          // The scope's own facets lead its picker, except an active `typedValue`
          // field still leads so new rows seed on the active value field.
          const hoisted = describeFacets(relAt, relDecoration, ctx.surfaceOpts);
          const consumed = consumedTopFields(relDecoration);
          return {
            at: relAt,
            fields: promoteActive([
              ...hoisted,
              ...(consumed.size ? retyped.filter((f) => !consumed.has(f.name)) : retyped),
            ]),
            decoration: relDecoration,
            ancestors,
            via: fieldName,
          };
        })()
      : scope;

  // A nested condition/filter is a sub-tree: build it over its own root, and on
  // every commit splice the whole sub-condition back under the array rule's key.
  let selectorClauseNodes: BuilderNode[] | undefined;
  const buildSub = (key: 'condition' | 'filter'): GroupNode => {
    const rawSub = rec[key];
    const subRoot = asGroupRoot((rawSub as Condition | undefined) ?? { all: [] });
    // Facets apply in element conditions only — never filters or aggregate windows.
    const subScope =
      key === 'condition' && !isAggregate ? relScope : { ...relScope, decoration: undefined };
    const subCtx: Ctx = {
      ...ctx,
      root: subRoot,
      positiveIssues: undefined,
      commit: (next) => {
        if (isRedundantOptionalSubCondition(rec, key, next)) {
          const { [key]: _drop, ...rest } = rec;
          ctx.commit(setNode(ctx.root, path, rest as Condition));
          return;
        }
        ctx.commit(setNode(ctx.root, path, { ...rec, [key]: next } as Condition));
      },
    };
    // Canonical facet shape (identity leading + one trailing user-rows group): the
    // rows group IS the facet's editable surface — its toggle, paths, and adds are
    // real, and the identity is simply not part of the view. Any other matched
    // shape renders raw under the badge: nothing is hidden, so a toggle honestly
    // changes what the user sees — and breaks the bind — instead of silently
    // absorbing a hidden clause.
    if (key === 'condition' && matchedFacet) {
      // The identity block is the fixed `where` prefix plus the selector clauses
      // right after it — a selector-backed facet (survey question, badge name)
      // has user-picked identity the `where` machinery can't know about.
      const lead = leadingIdentityCount(scope.at, matchedFacet, node);
      const kids = (subRoot as { all?: Condition[] }).all ?? [];
      const tail = kids[lead];
      if (lead > 0 && kids.length === lead + 1 && tail && isGroupNode(tail)) {
        // Selector clauses get real builder nodes even though they sit OUTSIDE
        // the rows group — the renderer's selector dropdowns read and write
        // through them (value/options; a complex OR-block selector comes back as
        // a group), while the toggle below can only ever re-key the rows group.
        // Their remove routes through the write seam so both removal gestures
        // land on the same shape (unwrap included).
        const whereLead = leadingWhereCount(matchedFacet, node);
        const clauseSlice = kids.slice(whereLead, lead);
        const selectorCtx: Ctx = matchedFacet.typedValue
          ? {
              ...subCtx,
              commit: (next) =>
                subCtx.commit(
                  retargetTypedValueRows(scope.at, matchedFacet, next, relScope.fields),
                ),
            }
          : subCtx;
        selectorClauseNodes = clauseSlice.length
          ? clauseSlice.map((clause, i) => {
              const built = buildNode(clause, [whereLead + i], depth + 1, selectorCtx, subScope);
              // An OR-block clause carries its field on its (uniform) children.
              const clauseField =
                (clause as { field?: string }).field ??
                (groupChildren(clause)?.[0] as { field?: string } | undefined)?.field;
              return clauseField
                ? {
                    ...built,
                    remove: () =>
                      selectorCtx.commit(
                        writeSelectorClause(matchedFacet, subRoot, clauseField, null),
                      ),
                  }
                : built;
            })
          : undefined;
        // A condition surface is never removable (matching the sub-root contract):
        // without the override, the rows group's own remove would leak here and
        // delete every user row in one gesture, stranding the hidden identity.
        const inner = buildGroup(tail, [lead], depth + 1, subCtx, subScope);
        return {
          ...inner,
          warnWhenEmpty: facetWarnWhenEmpty(inner),
          // The rows group is the outer facet's surface: not removable, never re-badged.
          remove: undefined,
          hoist: undefined,
          atomic: undefined,
          facetMode: undefined,
          selectors: undefined,
          selectorClauses: undefined,
          setSelectorClause: undefined,
        };
      }
    }
    const builtSub = buildGroup(subRoot, [], depth + 1, subCtx, subScope);
    return clearSyntheticEmpty(rawSub, builtSub);
  };

  // Aggregate target: a column of the RELATED model the mode reads, offered when the element
  // relation resolves. A scalar list has no columns: the mode reads its elements.
  const aggTargetFields = rel ? relScope.fields.filter((f) => modeReadsColumn(f, aggMode)) : [];
  const aggTargetField = rel ? relScope.fields.find((f) => f.name === agg.field) : undefined;
  const aggTargetReadable = rel
    ? aggTargetField !== undefined && modeReadsColumn(aggTargetField, aggMode)
    : agg.field === undefined && modeReadsKind(field?.kind, aggMode);
  const elementKindOf = (column: BuilderField | undefined): FieldKind | undefined =>
    rel ? column?.kind : field?.kind;
  const aggSeveral = aggMode === 'pick' && !picksOne(rec as WindowFields);
  const aggComparedKind = aggregateComparedKind(
    aggMode,
    elementKindOf(aggTargetField),
    rec.coerceType,
  );
  // A list pick's `contains` takes one member of the list, not a substring.
  const aggValueShape = ((): ValueShape => {
    if (!rec.operator) return 'none';
    if (aggSeveral) return 'scalar';
    return knownValueShape(String(rec.operator), 'field') ?? 'none';
  })();
  const aggValueOptions =
    aggMode === 'pick' && rec.coerceType === undefined
      ? valueOptionsOf(rel ? aggTargetField : field)
      : undefined;
  const setAggregateValue = (v: unknown) =>
    ctx.commit(setNode(ctx.root, path, { ...rec, value: v } as Condition));
  // json-rules gives a mode's comparisons.
  const aggOperators = getAggregateOperators(aggMode, { list: aggSeveral });
  // The modes every declared target runs — json-rules decides (`pick` is check() only).
  const needsCompiled = targetsOf(ctx).some((t) => t !== 'check');
  const aggModes = AGGREGATE_MODES.filter(
    (m) => m === agg.mode || !needsCompiled || isCompiledAggregateMode(m),
  );
  // A changed mode, column, list or `take` can leave what json-rules refuses there. A column the
  // mode does not read goes. `coerceType` stays only while the mode reads the same column. The
  // operator goes, with what it is compared with (a value, a path or a binding), when the mode no
  // longer offers it or the pick turned from one value into a list or back (`contains` is a
  // substring of one value and a member of a list). What it is compared with goes alone when the
  // kind compared changed. An operator the catalog does not know (a persisted legacy rule) stays.
  const fitAggregate = (next: Rec, columns: BuilderField[] = relScope.fields): Condition => {
    const nextAgg = (next.aggregate ?? {}) as { mode?: string; field?: string };
    const mode = aggregateModeOf(nextAgg.mode);
    const named = columns.find((f) => f.name === nextAgg.field);
    const column = named && modeReadsColumn(named, mode) ? named : undefined;
    const sameRead =
      columns === relScope.fields && mode === aggMode && column?.name === aggTargetField?.name;
    const { operator, value, path: comparedPath, bind, coerceType, ...rest } = next;
    const several = mode === 'pick' && !picksOne(next as WindowFields);
    const keepsOperator =
      operator === undefined ||
      operandClass(String(operator), 'field') === undefined ||
      (several === aggSeveral &&
        getAggregateOperators(mode, { list: several }).includes(operator as never));
    const kind = aggregateComparedKind(
      mode,
      columns === relScope.fields ? elementKindOf(column) : undefined,
      sameRead ? coerceType : undefined,
    );
    const keepsCompared =
      keepsOperator &&
      (kind === aggComparedKind ||
        (kind !== undefined &&
          aggComparedKind !== undefined &&
          NUMERIC_KINDS.includes(kind) &&
          NUMERIC_KINDS.includes(aggComparedKind)));
    return {
      ...rest,
      aggregate: { mode, ...(column ? { field: column.name } : {}) },
      ...(sameRead && coerceType !== undefined ? { coerceType } : {}),
      ...(keepsOperator && operator !== undefined ? { operator } : {}),
      ...(keepsCompared && value !== undefined ? { value } : {}),
      ...(keepsCompared && comparedPath !== undefined ? { path: comparedPath } : {}),
      ...(keepsCompared && bind !== undefined ? { bind } : {}),
    } as Condition;
  };
  // A window (`filter`) on an aggregate, where every target takes one — json-rules decides.
  const aggregateFilter =
    isAggregate &&
    (rec.filter !== undefined ||
      !targetIssues(scope, { ...rec, filter: { all: [] } } as Rec as Condition, ctx).some((issue) =>
        issue.code.endsWith('_window'),
      ));

  // Built ahead of the node literal: `buildSub('condition')` is what fills
  // `selectorClauseNodes`, and the literal reads that capture further up.
  const conditionNode =
    rel && (isAggregate || cat === 'predicate' || cat === 'count')
      ? buildSub('condition')
      : undefined;
  const filterNode = rel && (!isAggregate || aggregateFilter) ? buildSub('filter') : undefined;

  // The selector seam exists only where every part of it is real: the facet's
  // selectors must apply here ({@link selectorsApply} — single-hop, non-preset),
  // and the node must actually render a condition surface. A presence node
  // (empty/notEmpty) has no condition — offering a write into a subtree the
  // engine ignores and the builder never shows would hide dead data in the rule.
  const selectorFacet =
    matchedFacet?.selectors?.length &&
    rel &&
    !isAggregate &&
    conditionNode !== undefined &&
    selectorsApply(scope.at, matchedFacet)
      ? matchedFacet
      : undefined;

  const built: ArrayNode = {
    kind: 'array',
    id: nodeId(node, path),
    path,
    depth,
    relation: rel,
    field: {
      value: fieldName,
      options: selectableFields(scope.fields).map((f) => ({
        value: f.name,
        label: f.label,
        icon: f.icon,
      })),
      set: (name) => {
        const at = locate(name, scope);
        const next = at?.frame.fields.find((f) => f.name === at.name);
        if (!next) return;
        const id = rec.__id ? { __id: rec.__id as string } : {};
        // In aggregate mode, re-pointing at another list relation keeps the aggregate
        // (mode/operator/value preserved) but clears the target field — its related
        // model changed. A non-list target falls back to the ordinary rule shape.
        if (isAggregate && next.isList && next.relation) {
          // The window went with the old list, so a pick is now a list: what no longer fits goes.
          ctx.commit(
            setNode(
              ctx.root,
              path,
              fitAggregate(
                {
                  field: name,
                  aggregate: { mode: aggMode },
                  ...(rec.operator !== undefined ? { operator: rec.operator } : {}),
                  ...(rec.value !== undefined ? { value: rec.value } : {}),
                  ...id,
                },
                [],
              ),
            ),
          );
          return;
        }
        ctx.commit(
          setNode(ctx.root, path, ruleForField({ ...next, name }, rec.__id as string | undefined)),
        );
      },
      valid: field !== undefined,
    },
    hoist: hoistBadge(matchedFacet, scope.fields, fieldName ?? ''),
    selectors: selectorFacet?.selectors,
    selectorClauses: selectorFacet ? selectorClauseNodes : undefined,
    setSelectorClause: selectorFacet
      ? (selectorField, value) => {
          if (!selectorFacet.selectors?.some((s) => s.field === selectorField)) return;
          if (value === null && rec.condition === undefined) return;
          const written = writeSelectorClause(
            selectorFacet,
            rec.condition as Condition | undefined,
            selectorField,
            value,
          );
          if (written === rec.condition) return;
          const next = selectorFacet.typedValue
            ? retargetTypedValueRows(scope.at, selectorFacet, written, relScope.fields)
            : written;
          ctx.commit(setNode(ctx.root, path, { ...rec, condition: next } as Condition));
        }
      : undefined,
    facetMode: facetModeControl(matchedFacet, rec, path, ctx),
    atomic: matchedFacet && isPreset(matchedFacet) ? true : undefined,
    // Element-mode operator: absent on an aggregate node (it carries `aggregate`).
    arrayOperator: isAggregate
      ? undefined
      : {
          value: op,
          options: (field?.operators.array ?? []).map((o) => ({
            value: o,
            label: operatorLabel(o, ctx),
          })),
          hidden: matchedFacet ? true : undefined,
          set: (nextOp) => {
            const nextCat = arrayCat(nextOp);
            const { count, condition, ...restRec } = rec;
            const out: Rec = { ...restRec, arrayOperator: nextOp };
            if (nextCat !== 'presence' && condition !== undefined) out.condition = condition;
            if (nextCat === 'count' && count !== undefined) out.count = count;
            ctx.commit(setNode(ctx.root, path, out as Condition));
          },
        },
    // Aggregate mode: sum/avg over the related list → a threshold comparison. The
    // element window is authored via `condition` (below), not a separate control.
    aggregate: isAggregate
      ? {
          mode: aggMode,
          modeOptions: aggModes.map((m) => ({ value: m, label: AGGREGATE_MODE_LABELS[m] })),
          setMode: (m) =>
            ctx.commit(
              setNode(ctx.root, path, fitAggregate({ ...rec, aggregate: { ...agg, mode: m } })),
            ),
          field: {
            value: agg.field,
            options: aggTargetFields.map((f) => ({
              value: f.name,
              label: f.label,
              icon: f.icon,
              compilesToPrisma: columnCompilesToPrisma(f, aggMode),
            })),
            set: (name) =>
              ctx.commit(
                setNode(
                  ctx.root,
                  path,
                  fitAggregate({ ...rec, aggregate: { ...agg, field: name } }),
                ),
              ),
            valid: aggTargetReadable,
            compilesToPrisma: aggTargetField
              ? columnCompilesToPrisma(aggTargetField, aggMode)
              : undefined,
          },
          operator: {
            value: rec.operator as string | undefined,
            options: aggOperators.map((o) => ({ value: o, label: operatorLabel(o, ctx) })),
            set: (nextOp) => {
              // A scalar ↔ range switch must not carry the old operand: `between`
              // over a bare number (or `equals` over a pair) is an invalid rule with
              // no visible cause. Same-class switches keep the value; an operator the
              // catalog does not know (a persisted legacy rule) leaves it alone.
              const prev =
                rec.operator === undefined
                  ? undefined
                  : operandClass(String(rec.operator), 'field');
              const next = operandClass(nextOp, 'field');
              const sameShape = prev === undefined || next === undefined || prev === next;
              const { value: _v, ...rest } = rec;
              ctx.commit(
                setNode(ctx.root, path, {
                  ...(sameShape ? rec : rest),
                  operator: nextOp,
                } as Condition),
              );
            },
          },
          value: {
            current: rec.value,
            shape: aggValueShape,
            kind: aggComparedKind,
            options: aggValueOptions,
            set: setAggregateValue,
            ...buildValueInputControl({
              current: rec.value,
              shape: aggValueShape,
              kind: aggComparedKind,
              options: aggValueOptions,
              set: setAggregateValue,
              labels: ctx.controlLabels,
            }),
          },
        }
      : undefined,
    count:
      !isAggregate && cat === 'count'
        ? {
            value: rec.count as number | undefined,
            set: (n) => ctx.commit(setNode(ctx.root, path, { ...rec, count: n } as Condition)),
          }
        : undefined,
    // Element predicate (element mode) OR aggregate window (aggregate mode) — both
    // ride the same `condition` sub-builder scoped to the related model.
    condition: conditionNode,
    // `filter` is authored windowing — on an aggregate, only where the targets take it.
    filter: filterNode,
    window:
      filterNode !== undefined
        ? {
            ...buildSortControl(
              (rec.orderBy as WindowControl['orderBy'] | undefined) ?? [],
              relScope.fields
                .filter((f) => !f.relation && !f.isList)
                .map((f) => ({ value: f.name, label: f.label })),
              labelledOptions(ctx.controlLabels, 'sortDirection'),
              (orderBy) =>
                ctx.commit(
                  setNode(
                    ctx.root,
                    path,
                    withWindowKey(rec, 'orderBy', orderBy.length ? orderBy : undefined),
                  ),
                ),
            ),
            take: rec.take as number | undefined,
            // On an aggregate `take` decides whether a pick is one value or a list.
            setTake: (n) => {
              const next = withWindowKey(rec, 'take', n);
              ctx.commit(setNode(ctx.root, path, isAggregate ? fitAggregate(next as Rec) : next));
            },
            skip: rec.skip as number | undefined,
            setSkip: (n) => ctx.commit(setNode(ctx.root, path, withWindowKey(rec, 'skip', n))),
          }
        : undefined,
    removeFilter:
      filterNode !== undefined
        ? () => {
            const { filter: _f, ...restRec } = rec;
            ctx.commit(setNode(ctx.root, path, restRec as Condition));
          }
        : undefined,
    scopes: enclosingScopes(scope, ctx),
    // The engine's gates, plus the aggregate target picker's own validity (a column the mode
    // reads).
    valid:
      validateRuleInLens(enclose(scope, node), ctx.view.lens).ok &&
      targetIssues(scope, node, ctx).length === 0 &&
      (!isAggregate || aggTargetReadable),
    // A root array rule has no parent to splice out of — deleting it clears to a
    // blank group, mirroring the leaf-root behavior.
    remove: () => ctx.commit(path.length ? removeNode(ctx.root, path) : { all: [] }),
  };
  return built.atomic && matchedFacet
    ? { ...built, variables: presetVariables(matchedFacet, built) }
    : built;
};

const buildGroup = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): GroupNode => {
  const matched = scope.decoration ? matchFacet(scope.at, scope.decoration, node) : undefined;
  const preset = matched !== undefined && isPreset(matched);
  // A branch is a to-one relation surfaced as a scoped group, and always a *nested*
  // group — gating on `path.length` stops the whereless prefix heuristic from
  // capturing the root (and swapping its picker to the branch scope). A preset,
  // by contrast, is recognized anywhere including the root.
  const branchFacet = matched && !preset && path.length > 0 ? matched : undefined;
  const branch = branchFacet && facetBranchScope(scope.at, branchFacet, ctx.surfaceOpts);
  const groupScope: Scope = branch
    ? {
        at: scope.at,
        fields: branch.fields,
        ancestors: scope.ancestors,
        via: scope.via,
      }
    : scope;
  // The facet actually applied to this group: a preset (anywhere) or a branch (nested).
  const groupFacet = preset ? matched : branchFacet;
  const groupHoist = hoistBadge(groupFacet, scope.fields, branch?.prefix ?? '');

  // The root/anchor group can be retagged via `labels.models`; a facet shows its name.
  const groupLabel = groupHoist?.label ?? (path.length === 0 ? rootLabel(scope, ctx) : undefined);

  // Canonical branch shape (identity leading + one trailing user-rows group): the
  // rows group IS the facet's surface — built at its real path with the facet's
  // chrome; the identity is not part of the view, and removing the facet removes
  // the whole unit. Any other matched shape renders raw under the badge: nothing
  // hidden, so a toggle honestly changes what the user sees — and breaks the
  // bind — instead of silently absorbing a hidden clause.
  const identityLead =
    branchFacet && branch ? leadingIdentityCount(scope.at, branchFacet, node) : 0;
  const kids = groupChildren(node) ?? [];
  const rowsTail = kids[identityLead];
  // Branch identity is conjoined at the top of the group itself, so the selector
  // write seam targets the group directly.
  const selectorGroupFacet =
    branchFacet?.selectors?.length && branch && selectorsApply(scope.at, branchFacet)
      ? branchFacet
      : undefined;
  const setGroupSelectorClause = selectorGroupFacet
    ? (selectorField: string, value: unknown | null) => {
        if (!selectorGroupFacet.selectors?.some((s) => s.field === selectorField)) return;
        ctx.commit(
          setNode(
            ctx.root,
            path,
            writeSelectorClause(selectorGroupFacet, node, selectorField, value),
          ),
        );
      }
    : undefined;
  if (identityLead > 0 && kids.length === identityLead + 1 && rowsTail && isGroupNode(rowsTail)) {
    // Selector clauses get real builder nodes even though they sit outside the
    // rows surface (see the collection collapse in buildArray) — dropdowns read
    // and write through them while the toggle can only re-key the rows group.
    // Their remove routes through the write seam so both removal gestures land
    // on the same shape.
    const whereLead = branchFacet ? leadingWhereCount(branchFacet, node) : 0;
    const inner = buildGroup(rowsTail, [...path, identityLead], depth, ctx, groupScope);
    return {
      ...inner,
      warnWhenEmpty: facetWarnWhenEmpty(inner),
      label: groupLabel ?? inner.label,
      hoist: groupHoist,
      selectors: selectorGroupFacet?.selectors,
      selectorClauses:
        selectorGroupFacet && identityLead > whereLead
          ? kids.slice(whereLead, identityLead).map((clause, i) => {
              const built = buildNode(clause, [...path, whereLead + i], depth, ctx, groupScope);
              const clauseField =
                (clause as { field?: string }).field ??
                (groupChildren(clause)?.[0] as { field?: string } | undefined)?.field;
              return clauseField
                ? { ...built, remove: () => setGroupSelectorClause?.(clauseField, null) }
                : built;
            })
          : undefined,
      setSelectorClause: setGroupSelectorClause,
      atomic: undefined,
      facetMode: facetModeControl(groupFacet, node as Rec, path, ctx),
      remove: path.length ? () => ctx.commit(removeNode(ctx.root, path)) : undefined,
    };
  }

  const built: GroupNode = {
    kind: 'group',
    id: nodeId(node, path),
    path,
    depth,
    label: groupLabel,
    operator: {
      value: groupOperator(node) ?? 'all',
      set: (op) => ctx.commit(setNode(ctx.root, path, switchGroupOperator(node, op))),
      options: labelledOptions(ctx.controlLabels, 'groupOperator'),
    },
    children: kids.map((child, i) => buildNode(child, [...path, i], depth + 1, ctx, groupScope)),
    warnWhenEmpty: kids.length === 0,
    addRule: () => ctx.commit(addRule(ctx.root, path, defaultRule(groupScope.fields))),
    addGroup: () => ctx.commit(addRule(ctx.root, path, { all: [] })),
    canAddGroup: depth < ctx.maxDepth,
    hoist: groupHoist,
    atomic: preset ? true : undefined,
    facetMode: facetModeControl(groupFacet, node as Rec, path, ctx),
    selectors: selectorGroupFacet?.selectors,
    setSelectorClause: setGroupSelectorClause,
    remove: path.length ? () => ctx.commit(removeNode(ctx.root, path)) : undefined,
  };
  return preset && matched ? { ...built, variables: presetVariables(matched, built) } : built;
};

/**
 * The faceted ⇄ raw toggle — the session escape hatch from facet capture. `raw`
 * writes `__facetId: null`: recognition suspends, hoist/lock drop, and the
 * identity rows render as plain editable children. `faceted` deletes the key,
 * reopening the node to search — recognition resumes iff the rows still form
 * the facet. Offered whenever a facet governs the node or a detach is active.
 */
const facetModeControl = (
  matched: Facet | undefined,
  rec: Rec,
  path: RulePath,
  ctx: Ctx,
): FacetModeControl | undefined => {
  const detached = rec.__facetId === null;
  if (!matched && !detached) return undefined;
  return {
    value: detached ? 'raw' : 'faceted',
    set: (mode) => {
      if ((mode === 'raw') === detached) return;
      const { __facetId: _f, ...restRec } = rec;
      ctx.commit(
        setNode(
          ctx.root,
          path,
          (mode === 'raw' ? { ...rec, __facetId: null } : restRec) as Condition,
        ),
      );
    },
  };
};

const buildIf = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): IfNode => {
  const rec = node as Rec;
  const slot = (key: 'if' | 'then' | 'else') => {
    const raw = rec[key] as Condition | undefined;
    const normalized = asRoot(raw ?? undefined);
    const slotCtx =
      normalized === raw
        ? ctx
        : { ...ctx, root: setNode(ctx.root, path, { ...rec, [key]: normalized } as Condition) };
    return clearSyntheticEmpty(
      raw,
      buildNode(normalized, [...path, key], depth + 1, slotCtx, scope),
    );
  };
  return {
    kind: 'if',
    id: path.length ? path.join('.') : 'root',
    path,
    depth,
    if: slot('if'),
    then: slot('then'),
    else: rec.else !== undefined ? slot('else') : undefined,
    addElse:
      rec.else === undefined
        ? () =>
            ctx.commit(setNode(ctx.root, path, { ...rec, else: { all: [] } } as Rec as Condition))
        : undefined,
    removeElse:
      rec.else !== undefined
        ? () => {
            const { else: _drop, ...rest } = rec;
            ctx.commit(setNode(ctx.root, path, rest as Condition));
          }
        : undefined,
    valid:
      validateRuleInLens(enclose(scope, node), ctx.view.lens).ok &&
      targetIssues(scope, node, ctx).length === 0,
    remove: () => ctx.commit(path.length ? removeNode(ctx.root, path) : { all: [] }),
  };
};

const buildNode = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): BuilderNode =>
  isGroupNode(node)
    ? buildGroup(node, path, depth, ctx, scope)
    : isIfNode(node)
      ? buildIf(node, path, depth, ctx, scope)
      : isArrayNode(node) || isAggregateNode(node)
        ? buildArray(node, path, depth, ctx, scope)
        : buildLeaf(node, path, depth, ctx, scope);

/** The root is the condition itself — never synthetically wrapped. Only an absent condition
 *  becomes `empty` — a blank group by default (a first-class, add-into-able container), or a
 *  caller-supplied scaffold; a bare leaf or `true`/`false` stays bare. Absence is `undefined`
 *  only: a `null` from a DB row is the caller's to normalize at its own boundary. */
export const asRoot = (cond: Condition | undefined, empty: Condition = { all: [] }): Condition =>
  cond === undefined ? empty : cond;

/**
 * Build the headless descriptor tree from a condition + the view it is authored in. The root is
 * whatever the condition is — a group, a field leaf, an array rule, or a `true`/`false` literal
 * leaf — never force-wrapped. Pure: every action computes the next condition and calls `commit`.
 */
export const buildRoot = (
  root: Condition | undefined,
  view: LensView,
  fields: BuilderField[],
  maxDepth: number,
  commit: (next: Condition) => void,
  opts: { decoration?: Decoration; surfaceOpts?: SurfaceOptions } = {},
): BuilderNode => {
  const normalized = asRoot(root ?? undefined);
  const surfaceOpts = surfaceOptionsWithLabels(opts.decoration?.labels, opts.surfaceOpts);
  const ctx: Ctx = {
    root: normalized,
    maxDepth,
    commit,
    view,
    decoration: opts.decoration,
    surfaceOpts,
    controlLabels: controlLabelsOf(surfaceOpts),
    schema: schemaOf(view.lens),
  };
  if (ctx.surfaceOpts.positive)
    ctx.positiveIssues = validateRule(stripMeta(normalized), {
      ...ctx.schema,
      positive: ctx.surfaceOpts.positive,
      ...(ctx.surfaceOpts.rowKey ? { rowKey: ctx.surfaceOpts.rowKey } : {}),
    }).errors;
  return clearSyntheticEmpty(
    root,
    buildNode(normalized, [], 0, ctx, {
      at: viewRoot(view),
      fields,
      decoration: opts.decoration,
      ancestors: [],
    }),
  );
};
