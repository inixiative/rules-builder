import { fieldOf, modelOf, own } from '@inixiative/field-map';
import {
  type ArrayOperator,
  type Condition,
  type DateExpr,
  type FieldKind,
  type FieldMapEntry,
  getLensRoot,
  type RuleValue,
  relationTargetOf,
  validateRuleInLens,
} from '@inixiative/json-rules';
import { useEffect, useMemo } from 'react';
import { ruleForField } from '../builder/nodes';
import {
  asGroupRoot,
  getNode,
  groupChildren,
  groupOperator,
  normalizeGroups,
  type RulePath,
  setNode,
} from '../core/tree';
import type { Decor, DecorationLabels } from './decor';
import {
  anchorPathOf,
  type BuilderField,
  describeFieldPath,
  describeScopeFields,
  type LensView,
  listRelationScopeAt,
  operatorsForKind,
  type SurfaceOptions,
  type ViewAt,
  type ViewVisit,
  viewAt,
  viewRoot,
  visitOf,
} from './surface';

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

/** A preset facet aliases a whole pre-authored condition (atomic; no pickers). */
export const isPreset = (facet: Facet): boolean => facet.condition !== undefined;

export type VariableSlot = { path: RulePath; variable: Variable };

const VALUE_SOURCE_KEYS = ['value', 'path', 'bind'] as const;

/** A template in the builder's own shape ({@link normalizeGroups}) — the shape
 *  slot paths address, ids fold, and recognition compares. */
const templateOf = (facet: Facet): Condition => normalizeGroups(facet.condition as Condition);

/** Every variable slot in a preset template, by builder path (the same `RulePath`
 *  `getNode` / `setNode` address the built tree with, on the builder's shape —
 *  {@link normalizeGroups}) — a slot sits ON the leaf or aggregate rule that
 *  carries `variable`. Template order, depth-first. */
export const variableSlots = (template: FacetCondition): VariableSlot[] => {
  const out: VariableSlot[] = [];
  const walk = (node: unknown, path: RulePath) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const rec = node as Record<string, unknown>;
    if (rec.variable !== undefined) out.push({ path, variable: rec.variable as Variable });
    const kids = groupChildren(node as Condition);
    if (kids) for (const [i, kid] of kids.entries()) walk(kid, [...path, i]);
    for (const key of ['condition', 'filter', 'if', 'then', 'else'] as const)
      if (rec[key] !== undefined) walk(rec[key], [...path, key]);
  };
  walk(normalizeGroups(template as Condition), []);
  return out;
};

/** The template with each slot's `variable` replaced by `replacement(slot)` —
 *  the value-source key(s) that stand in for it, or nothing (an open slot). */
const mapSlots = (
  template: Condition,
  slots: VariableSlot[],
  replacement: (slot: VariableSlot) => Record<string, unknown>,
): Condition =>
  slots.reduce<Condition>((acc, slot) => {
    const { variable: _v, ...rest } = getNode(acc, slot.path) as Record<string, unknown>;
    return setNode(acc, slot.path, { ...rest, ...replacement(slot) } as Condition);
  }, template);

/** The template with its slot AND value-source keys blanked at `paths` — what is
 *  left is the body two presets are compared on. A path the template has no node
 *  at is left alone (the bodies then differ structurally anyway). */
const maskAt = (template: Condition, paths: RulePath[]): Condition =>
  paths.reduce<Condition>((acc, path) => {
    const at = getNode(acc, path);
    if (!at || typeof at !== 'object') return acc;
    const { variable: _v, value: _a, path: _p, bind: _b, ...rest } = at as Record<string, unknown>;
    return setNode(acc, path, rest as Condition);
  }, template);

const valueSourceOf = (node: unknown): Record<string, unknown> => {
  if (!node || typeof node !== 'object') return {};
  const rec = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of VALUE_SOURCE_KEYS) if (rec[key] !== undefined) out[key] = rec[key];
  return out;
};

/** The condition a preset inserts: every slot filled with its default; an open
 *  slot inserts with no value source at all — the tree state a freshly added
 *  leaf has, so the save gate blocks until the user fills it. */
export const presetSeed = (facet: Facet): Condition => {
  const template = templateOf(facet);
  return mapSlots(template, variableSlots(template), ({ variable }) =>
    variable.default !== undefined ? { value: variable.default } : {},
  );
};

/** The template with each slot taking whatever value source `node` has at that
 *  position — so comparing the result to `node` asks "equal everywhere but the
 *  slots?". A slot the node hasn't filled stays open on both sides. Both sides
 *  are read on the builder's shape. */
const fillVariables = (template: Condition, slots: VariableSlot[], node: Condition): Condition => {
  const shaped = normalizeGroups(node);
  return mapSlots(template, slots, ({ path }) => valueSourceOf(getNode(shaped, path)));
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

type Model = { mapName: string; modelName: string };
type LeafResolved = { kind: 'leaf'; field: string; owner: ViewAt };
type CollectionResolved = {
  kind: 'collection';
  /** The visit the list relation sits on. */
  listOwner: ViewAt;
  listField: string;
  listPath: string;
  target: Model;
  /** The visit the list relation leads to — its elements. */
  targetAt: ViewAt;
  elementLeaf?: string;
};
type BranchResolved = { kind: 'branch'; prefix: string; targetAt: ViewAt };
type Resolved = LeafResolved | CollectionResolved | BranchResolved;

/** One field of a scope's visit, and — for a relation the lens shows there — the visit it
 *  leads to. `undefined` for a field the lens doesn't show on this path. */
type Hop = { entry: FieldMapEntry; target?: Model; next?: ViewAt };
const hopAt = (scope: ViewAt, name: string): Hop | undefined => {
  const visit = visitOf(scope);
  if (!visit || !Object.hasOwn(visit.fields, name)) return undefined;
  const entry = visit.fields[name];
  const target = relationTargetOf(entry, visit.mapName) ?? undefined;
  return {
    entry,
    target,
    next: target ? viewAt(scope, name) : undefined,
  };
};

/**
 * Classify a facet path against the visits the lens shows from `scope`. To-one hops are
 * traversed freely; the first *list* relation makes it a collection anchored there, with
 * the remainder as the element leaf. Returns `undefined` — the facet is dropped — for a
 * path the lens doesn't show (a relation it doesn't turn on there included) or a bare
 * relation leaf (not a value).
 */
const resolvePath = (scope: ViewAt, path: string | undefined): Resolved | undefined => {
  if (!path) return undefined;
  const segments = path.split('.');
  let at = scope;
  for (let i = 0; i < segments.length; i++) {
    const hop = hopAt(at, segments[i]);
    if (!hop) return undefined;
    if (hop.entry.isList) {
      if (!hop.target || !hop.next) return undefined;
      return {
        kind: 'collection',
        listOwner: at,
        listField: segments[i],
        listPath: segments.slice(0, i + 1).join('.'),
        target: hop.target,
        targetAt: hop.next,
        elementLeaf: segments.slice(i + 1).join('.') || undefined,
      };
    }
    if (i === segments.length - 1) {
      // a bare to-one relation → a branch (a scoped group of its `prefix.field` conditions).
      if (hop.target)
        return hop.next ? { kind: 'branch', prefix: path, targetAt: hop.next } : undefined;
      return {
        kind: 'leaf',
        field: segments[i],
        owner: at,
      };
    }
    if (!hop.next) return undefined;
    at = hop.next;
  }
  return undefined;
};

/** A `where` may be a single condition or an `all` group — normalize to the flat
 *  list of leading conditions it contributes. */
export const whereConditions = (where: Condition | undefined): Condition[] => {
  if (!where) return [];
  const all = (where as { all?: Condition[] }).all;
  return Array.isArray(all) ? all : [where];
};

/** The facets for a `mapName:modelName` scope — `map:Model` beats bare `Model`. */
export const modelFacets = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Facet[] =>
  decoration?.models?.[`${mapName}:${modelName}`] ?? decoration?.models?.[modelName] ?? [];

/** The decoration a nested scope matches against; `undefined` = no recognition there. */
export const scopedDecoration = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Decoration | undefined => {
  const facets = modelFacets(decoration, mapName, modelName);
  if (!facets.length) return undefined;
  return { facets, models: decoration?.models, labels: decoration?.labels };
};

/** Scope-qualified stamp: the resolved `map:Model` of the matching lens (bridges
 *  make bare model names ambiguous). A foreign stamp resolves to no facet and
 *  falls through to an ordinary search. */
export const scopedFacetId = (scope: ViewAt, facet: Facet): string => {
  const visit = visitOf(scope);
  return `${visit ? `${visit.mapName}:${visit.model}` : scope.at}/${facetId(facet)}`;
};

/** A stable id — the selector option value and React key. Only the *fixed* `where`
 *  folds in (it is identity); `defaultWhere` is editable, so it never does. The
 *  `where` is canonicalized (like every comparison here) so key order doesn't
 *  yield different ids for structurally identical wheres. Unscoped by design —
 *  it is also the picker field name; the scope prefix lives on the stamp. */
export const facetId = (facet: Facet): string => {
  if (facet.condition !== undefined) return `#preset:${JSON.stringify(canonical(facet.condition))}`;
  return facet.where
    ? `${facet.path}#${JSON.stringify(canonical(facet.where))}`
    : (facet.path ?? '');
};

// A rehydrated node carries metadata the authored `where` never has (coerceType
// from coerceRule, `_`-prefixed editor keys like __id/__groupId — the same
// prefix stripMeta strips). Drop it and sort keys so the leading-block comparison
// is order- and coercion-insensitive.
const isMetaKey = (key: string): boolean => key === 'coerceType' || key.startsWith('_');
/** The one comparator behind ids, `where` matching, and preset recognition. It
 *  compares the builder's shape ({@link normalizeGroups} — `X` and `{ all: [X] }`
 *  are one rule), and on a rule node erases a variable's body
 *  (default/options/range) to the bare marker: it is editable, so — like
 *  `defaultWhere` — it never folds into identity. Below a rule's `value` there is
 *  only data: a `variable` key there is a Json literal, and stays one. */
const STRUCTURAL_KEYS = new Set(['all', 'any', 'condition', 'filter', 'if', 'then', 'else']);
const canonical = (value: unknown, structural = true): unknown => {
  if (Array.isArray(value)) return value.map((v) => canonical(v, structural));
  if (value && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(rec).sort()) {
      if (isMetaKey(key)) continue;
      if (structural && key === 'variable') out[key] = {};
      else if (structural && (key === 'condition' || key === 'filter'))
        out[key] = canonical(normalizeGroups(asGroupRoot(rec[key] as Condition)), true);
      else out[key] = canonical(rec[key], structural && STRUCTURAL_KEYS.has(key));
    }
    return out;
  }
  return value;
};

const sameConditions = (a: Condition[], b: Condition[]): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** True when `lead` is a leading prefix of `conds` (both canonicalized). An empty
 *  `lead` (a facet with no fixed `where`) is a prefix of everything — which is why
 *  a no-`where` facet collides with any `where` facet on the same target. */
const isLeadingPrefix = (lead: Condition[], conds: Condition[]): boolean =>
  lead.length <= conds.length && sameConditions(lead, conds.slice(0, lead.length));

/** Every `lead` clause appears somewhere in `conds` (order-tolerant identity).
 *  Multiset containment over canonicalized clauses — an AI- or hand-authored
 *  block that carries the identity clauses in any order still matches. */
const isSubset = (lead: Condition[], conds: Condition[]): boolean => {
  if (lead.length > conds.length) return false;
  const pool = conds.map((c) => JSON.stringify(canonical(c)));
  for (const clause of lead) {
    const key = JSON.stringify(canonical(clause));
    const at = pool.indexOf(key);
    if (at < 0) return false;
    pool.splice(at, 1);
  }
  return true;
};

const buildLeafField = (
  facet: Facet,
  resolved: LeafResolved,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  if (facet.path === undefined) return undefined;
  const base = describeScopeFields(resolved.owner, opts).find((f) => f.name === resolved.field);
  if (!base) return undefined;
  return {
    ...base,
    name: facet.path,
    label: facet.label ?? base.label,
    icon: facet.icon ?? base.icon,
  };
};

/** The element leaf's descriptor with any `kind` override applied — used to seed
 *  the value rule and (on rehydration) to retype the element surface. */
export const facetElementLeaf = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): BuilderField | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'collection' || !resolved.elementLeaf) return undefined;
  const leaf = describeScopeFields(resolved.targetAt, opts).find(
    (f) => f.name === resolved.elementLeaf,
  );
  if (!leaf) return undefined;
  return facet.kind
    ? {
        ...leaf,
        kind: facet.kind,
        operators: operatorsForKind(facet.kind, opts.targets, opts.positive && 'strict'),
      }
    : leaf;
};

/** How many of a matched `node`'s leading conditions are the facet's fixed `where`
 *  (0 when it isn't at this node — e.g. an upstream traversal node whose `where`
 *  lives deeper). A renderer hides exactly this many. Reads an array node's
 *  `condition.all` or a group's own `all`/`any`. */
export const leadingWhereCount = (facet: Facet, node: Condition): number => {
  const lead = whereConditions(facet.where);
  if (lead.length === 0) return 0;
  const rec = node as { condition?: Condition; all?: Condition[] };
  // Identity counts only inside an `all` compound — in an `any`, the clause is a
  // disjunct, not identity.
  const conds = rec.condition
    ? ((rec.condition as { all?: Condition[] }).all ?? [])
    : (rec.all ?? []);
  return isLeadingPrefix(lead, conds) ? lead.length : 0;
};

/** The declared selector field a condition belongs to, or `undefined` when it is
 *  an ordinary row. Two shapes qualify — the picked-through-a-dropdown identity
 *  of a selector-backed facet (a survey QUESTION, a badge NAME):
 *   - a leaf on a declared selector field (operator unchecked — `equals`, `in`,
 *    whatever authored it, the clause belongs to the selector, not to the rows);
 *   - a compound whose every child is a leaf on the SAME declared selector field
 *    (an internal OR — "question is Q1 or Q2" — is the selector's clause as its
 *    own block; left among the rows, the group toggle could absorb it). */
const selectorClauseField = (facet: Facet, cond: Condition): string | undefined => {
  if (!cond || typeof cond !== 'object') return undefined;
  if ('arrayOperator' in cond || 'aggregate' in cond) return undefined;
  const declared = (field: unknown): field is string =>
    (facet.selectors ?? []).some((s) => s.field === field);
  if ('field' in cond) {
    const field = (cond as { field?: unknown }).field;
    return declared(field) ? field : undefined;
  }
  const kids = groupChildren(cond);
  if (!kids?.length) return undefined;
  const first = (kids[0] as { field?: unknown } | undefined)?.field;
  if (!declared(first)) return undefined;
  const uniform = kids.every(
    (c) =>
      c &&
      typeof c === 'object' &&
      !('arrayOperator' in c) &&
      !('aggregate' in c) &&
      (c as { field?: unknown }).field === first,
  );
  return uniform ? first : undefined;
};

const isSelectorClause = (facet: Facet, cond: Condition): boolean =>
  selectorClauseField(facet, cond) !== undefined;

/** {@link selectorClauseField} with the positional rule the live surfaces share:
 *  a clause in the FINAL position is never the selector's — a canonical tree
 *  always ends with the rows group, so whatever sits last is the rows surface
 *  (a compound) or an ordinary row (a leaf the collapse would have nothing to
 *  present after). This keeps read and write agreeing: what renders as a row is
 *  never replaced or deleted by the dropdown. Ingest normalization is the one
 *  order-tolerant claimer and uses its own, lenient rule. */
const selectorClauseAt = (facet: Facet, conds: Condition[], index: number): string | undefined => {
  const cond = conds[index];
  if (!cond || index === conds.length - 1) return undefined;
  return selectorClauseField(facet, cond);
};

/**
 * Whether selector identity applies to this facet at all: only where the
 * machinery can actually see the clause — a BRANCH group (identity sits at the
 * top of the group itself) or a SINGLE-hop collection (the facet's block is the
 * node's own condition). A multi-hop collection's block lives down a traversal
 * chain the builder renders as nested nodes; recognition, normalization, and
 * the write seam all stay hands-off there, so nothing is ever claimed, hidden,
 * or written at the wrong model scope. Presets are atomic: never.
 */
/** Zero inner hops (the element leaf crosses no further list). Multi-hop
 *  facets are picker seeds only — the inner block belongs to the model scope. */
const collectionSingleHop = (resolved: CollectionResolved): boolean => {
  let at = resolved.targetAt;
  for (const seg of resolved.elementLeaf?.split('.') ?? []) {
    const hop = hopAt(at, seg);
    if (!hop) return true; // a Json sub-path tail — no list left to cross
    if (hop.entry.isList) return false;
    if (!hop.next) return true;
    at = hop.next;
  }
  return true;
};

export const selectorsApply = (scope: ViewAt, facet: Facet): boolean => {
  if (!facet.selectors?.length || isPreset(facet)) return false;
  const resolved = resolvePath(scope, facet.path);
  if (!resolved) return false;
  if (resolved.kind === 'branch') return true;
  return resolved.kind === 'collection' && collectionSingleHop(resolved);
};

type ResolvedTypedValue = {
  targetAt: ViewAt;
  elementLeaf?: string;
  keyBy: string;
  types: Record<string, string>;
};

const resolveTypedValue = (scope: ViewAt, facet: Facet): ResolvedTypedValue | undefined => {
  if (!facet.typedValue || !facet.selectors?.length || isPreset(facet)) return undefined;
  if (!Object.keys(facet.typedValue.types).length) return undefined;
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'collection' || !collectionSingleHop(resolved)) return undefined;
  if (resolved.elementLeaf?.includes('.')) return undefined;
  return {
    targetAt: resolved.targetAt,
    elementLeaf: resolved.elementLeaf,
    keyBy: facet.typedValue.keyBy,
    types: facet.typedValue.types,
  };
};

const matchesValueField = (field: string, name: string): boolean =>
  field === name || field.startsWith(`${name}.`);

const pinEntryOptions = (
  entry: FieldMapEntry,
  selectorField: string,
  siblings: Condition[],
): NonNullable<FieldMapEntry['options']> => {
  const options = entry.options ?? [];
  if (!entry.groupBy?.length || !options.length) return options;
  const prefix = selectorField.includes('.')
    ? `${selectorField.slice(0, selectorField.lastIndexOf('.'))}.`
    : '';
  const constraints = new Map<number, Set<string>>();
  for (const sibling of siblings) {
    if (!sibling || typeof sibling !== 'object') continue;
    const r = sibling as { field?: unknown; operator?: string; value?: unknown };
    if (typeof r.field !== 'string' || r.value === undefined || r.value === '') continue;
    let axis = entry.groupBy.indexOf(r.field);
    if (axis < 0 && prefix && r.field.startsWith(prefix))
      axis = entry.groupBy.indexOf(r.field.slice(prefix.length));
    if (axis < 0) continue;
    const keys =
      r.operator === 'equals'
        ? new Set([String(r.value)])
        : r.operator === 'in' && Array.isArray(r.value)
          ? new Set(r.value.map(String))
          : undefined;
    if (!keys) continue;
    const prev = constraints.get(axis);
    constraints.set(axis, prev ? new Set([...prev].filter((k) => keys.has(k))) : keys);
  }
  if (!constraints.size) return options;
  return options.filter(
    (o) =>
      o.groups !== undefined &&
      [...constraints].every(([i, keys]) => o.groups?.[i] !== undefined && keys.has(o.groups[i])),
  );
};

const activeTypedValueField = (
  tv: ResolvedTypedValue,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const conds =
    condition && groupOperator(condition) === 'all' ? (groupChildren(condition) ?? []) : [];
  const start = condition ? leadingWhereCount(facet, condition) : 0;
  for (const selector of facet.selectors ?? []) {
    const clause = conds.find(
      (_c, i) => i >= start && selectorClauseAt(facet, conds, i) === selector.field,
    ) as { operator?: string; value?: unknown } | undefined;
    if (clause?.operator !== 'equals' || clause.value == null) continue;
    const leaf = resolvePath(tv.targetAt, selector.field);
    const entry = leaf?.kind === 'leaf' ? visitOf(leaf.owner)?.fields[leaf.field] : undefined;
    const axis = entry?.groupBy?.indexOf(tv.keyBy) ?? -1;
    if (axis < 0 || !entry) continue;
    const siblings = conds.filter((c) => c !== clause);
    const option = pinEntryOptions(entry, selector.field, siblings).find(
      (o) => String(o.value) === String(clause.value),
    );
    const key = option?.groups?.[axis];
    const mapped = key !== undefined && Object.hasOwn(tv.types, key) ? tv.types[key] : undefined;
    if (mapped) return mapped;
  }
  return tv.elementLeaf;
};

/** The active element value field a collection facet compares under `condition`
 *  (the node's own block): the typed value field chosen through
 *  {@link Facet.typedValue} from the picked selector option, else the facet
 *  path's own value field. `undefined` when `typedValue` is unset or does not
 *  apply. */
export const typedValueFieldFor = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const tv = resolveTypedValue(scope, facet);
  return tv ? activeTypedValueField(tv, facet, condition) : undefined;
};

/** `condition` with every user row on another value field of the facet's
 *  `typedValue` family replaced by a fresh rule on the active value field.
 *  Leading identity clauses (`where` and hoisted selector clauses) and rows on
 *  unrelated fields pass through untouched. */
export const retargetTypedValueRows = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition,
  fields: BuilderField[],
): Condition => {
  const tv = resolveTypedValue(scope, facet);
  if (!tv) return condition;
  const targetName = activeTypedValueField(tv, facet, condition);
  const target = targetName ? fields.find((f) => f.name === targetName) : undefined;
  if (!target) return condition;
  const family = new Set(
    tv.elementLeaf ? [tv.elementLeaf, ...Object.values(tv.types)] : Object.values(tv.types),
  );
  const walk = (cond: Condition): Condition => {
    const kids = groupChildren(cond);
    const key = groupOperator(cond);
    if (kids && key)
      return { ...(cond as Record<string, unknown>), [key]: kids.map(walk) } as Condition;
    if (typeof cond === 'boolean') return cond;
    const rec = cond as Record<string, unknown>;
    if ('if' in rec && 'then' in rec) {
      return {
        ...rec,
        if: walk(rec.if as Condition),
        then: walk(rec.then as Condition),
        ...(rec.else !== undefined ? { else: walk(rec.else as Condition) } : {}),
      } as Condition;
    }
    if (typeof rec.field !== 'string') return cond;
    if (matchesValueField(rec.field, target.name)) return cond;
    const inFamily = [...family].some((name) => matchesValueField(rec.field as string, name));
    if (!inFamily) return cond;
    return ruleForField(target, typeof rec.__id === 'string' ? rec.__id : undefined);
  };
  // Preserve leading identity clauses (`where` + hoisted selectors) untouched.
  const lead = leadingIdentityCount(scope, facet, condition);
  if (lead > 0 && groupOperator(condition) === 'all') {
    const kids = groupChildren(condition) ?? [];
    return {
      ...(condition as Record<string, unknown>),
      all: [...kids.slice(0, lead), ...kids.slice(lead).map(walk)],
    } as Condition;
  }
  return walk(condition);
};

/** {@link leadingWhereCount} generalized to the full identity block: the fixed
 *  `where` prefix plus — immediately after it — the first clause per declared
 *  selector field. A selector clause is identity the `where` machinery can't see
 *  (it's user-picked data, not decoration), yet absorbing it into an `any` breaks
 *  the facet's meaning exactly the same way — "answered the question at all OR
 *  gave one of these answers". Duplicate clauses on a selector field stay
 *  ordinary rows (only the first is the selector's own knob). Where selectors
 *  don't apply ({@link selectorsApply} — multi-hop collections, presets), this
 *  is exactly {@link leadingWhereCount}. */
export const leadingIdentityCount = (scope: ViewAt, facet: Facet, node: Condition): number => {
  if (!selectorsApply(scope, facet)) return leadingWhereCount(facet, node);
  const whereLead = whereConditions(facet.where);
  const rec = node as { condition?: Condition; all?: Condition[] };
  // Identity counts only inside an `all` compound — in an `any`, the clauses are
  // disjuncts, not identity.
  const conds = rec.condition
    ? ((rec.condition as { all?: Condition[] }).all ?? [])
    : (rec.all ?? []);
  if (whereLead.length > 0 && !isLeadingPrefix(whereLead, conds)) return 0;
  let count = whereLead.length;
  const seen = new Set<string>();
  while (count < conds.length) {
    const field = selectorClauseAt(facet, conds, count);
    if (field === undefined || seen.has(field)) break;
    seen.add(field);
    count += 1;
  }
  return count;
};

/**
 * The field surface a branch facet's group is authored against, each re-`name`d to
 * its `prefix.…` dotted path so a leaf emits the real path. It walks the visits the
 * lens shows below the branch — the lens fixes the depth (only relations turned on
 * are followed, and model defaults grow a tree), so there is no cap here. It
 * reaches:
 *  - scalar/enum values of the branch model and its nested to-one relations
 *    (`account.owner.email`) — the nested-branch case as flattened deep paths;
 *  - **list relations** at each level, kept selectable so they build a nested array
 *    node (`account.contracts …`) rather than a broken flat leaf.
 */
export const branchFields = (
  target: ViewAt,
  prefix: string,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const out: BuilderField[] = [];
  const walk = (at: ViewAt, path: string) => {
    for (const f of describeScopeFields(at, opts)) {
      const name = `${path}.${f.name}`;
      if (f.isList) {
        out.push({ ...f, name }); // a list → an array node, never descended flat
      } else if (f.relation) {
        walk(viewAt(at, f.name), name);
      } else {
        out.push({ ...f, name });
      }
    }
  };
  walk(target, prefix);
  return out;
};

/** The scope a branch facet's group is authored against — its `prefix` and the
 *  prefixed field surface. `undefined` when the facet isn't a branch. */
export const facetBranchScope = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): { prefix: string; fields: BuilderField[] } | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'branch') return undefined;
  return {
    prefix: resolved.prefix,
    fields: branchFields(resolved.targetAt, resolved.prefix, opts),
  };
};

const branchSeed = (facet: Facet, resolved: BranchResolved, opts: SurfaceOptions): Condition => {
  const [first] = branchFields(resolved.targetAt, resolved.prefix, opts);
  // `defaultWhere` is array-only (see its doc) — a branch takes only its fixed
  // identity `where` plus a first blank leaf, the leaf in its own rows group
  // (the canonical facet shape: identity outside every user control).
  const identity = whereConditions(facet.where);
  const rows = first ? [ruleForField(first)] : [];
  return { all: identity.length ? [...identity, { all: rows }] : rows } as Condition;
};

/** Whether a path from `scope` crosses a list relation. */
const pathHasList = (scope: ViewAt, segments: string[]): boolean => {
  let at = scope;
  for (const seg of segments) {
    const hop = hopAt(at, seg);
    if (!hop) return false;
    if (hop.entry.isList) return true;
    if (!hop.next) return false;
    at = hop.next;
  }
  return false;
};

/** The value rule at the end of a to-one-only path within an element model. */
const leafRuleAt = (
  scope: ViewAt,
  segments: string[],
  kind: FieldKind | undefined,
  opts: SurfaceOptions,
): Condition | null => {
  let at = scope;
  for (let i = 0; i < segments.length - 1; i++) {
    const next = hopAt(at, segments[i])?.next;
    if (!next) return null;
    at = next;
  }
  const found = describeScopeFields(at, opts).find((f) => f.name === segments[segments.length - 1]);
  if (!found) return null;
  const leaf: BuilderField = {
    ...found,
    name: segments.join('.'),
    ...(kind ? { kind, operators: operatorsForKind(kind, opts.targets, opts.positive) } : {}),
  };
  return ruleForField(leaf);
};

/** How many array boundaries a path crosses — the number of traversal operators
 *  it needs (see {@link validateDecoration}). */
export const arrayTraversalCount = (scope: ViewAt, path: string | undefined): number => {
  if (!path) return 0;
  let at = scope;
  let count = 0;
  for (const seg of path.split('.')) {
    const hop = hopAt(at, seg);
    if (!hop) break;
    if (hop.entry.isList) count++;
    if (!hop.next) break;
    at = hop.next;
  }
  return count;
};

/**
 * Build the array-node structure for a collection path. Every array boundary the
 * path crosses becomes an array node whose operator is the next entry of `ops`
 * (defaulting to `any`) — one operator per traversal. The `where` and value leaf
 * sit at the innermost element, the model the path travels to. So
 * `orders.customFields.value` with `where key=nps` and `ops [any, any]` seeds
 * `orders any ( customFields any ( key=nps AND value ) )`.
 */
const buildCollection = (
  scope: ViewAt,
  segments: string[],
  ops: ArrayOperator[],
  opIndex: { i: number },
  where: Condition | undefined,
  kind: FieldKind | undefined,
  opts: SurfaceOptions,
): Condition | null => {
  let at = scope;
  for (let i = 0; i < segments.length; i++) {
    const hop = hopAt(at, segments[i]);
    if (!hop) return null;
    if (hop.entry.isList) {
      const target = hop.next;
      if (!target) return null;
      const listField = segments.slice(0, i + 1).join('.');
      const rest = segments.slice(i + 1);
      const op = ops[opIndex.i++] ?? 'any';
      if (pathHasList(target, rest)) {
        const inner = buildCollection(target, rest, ops, opIndex, where, kind, opts);
        return {
          field: listField,
          arrayOperator: op,
          condition: { all: inner ? [inner] : [] },
        } as Condition;
      }
      const leaf = rest.length ? leafRuleAt(target, rest, kind, opts) : null;
      const identity = whereConditions(where);
      // Canonical facet shape: the user's rows live in their own group from birth —
      // the identity is a sibling, structurally outside every user control, so no
      // toggle can ever absorb it.
      return {
        field: listField,
        arrayOperator: op,
        condition: {
          all: identity.length ? [...identity, { all: leaf ? [leaf] : [] }] : leaf ? [leaf] : [],
        },
      } as Condition;
    }
    if (!hop.next) return null;
    at = hop.next;
  }
  return null;
};

const collectionSeed = (scope: ViewAt, facet: Facet, opts: SurfaceOptions): Condition =>
  buildCollection(
    scope,
    (facet.path ?? '').split('.'),
    facet.defaultWhere ?? [],
    { i: 0 },
    facet.where,
    facet.kind,
    opts,
  ) ??
  ({
    field: facet.path,
    arrayOperator: facet.defaultWhere?.[0] ?? 'any',
    condition: { all: [] },
  } as Condition);

/** Attach `labels` onto `opts` when `opts.labels` is unset. */
export const surfaceOptionsWithLabels = (
  labels: DecorationLabels | undefined,
  opts: SurfaceOptions = {},
): SurfaceOptions => (opts.labels || !labels ? opts : { ...opts, labels });

/**
 * Resolve a decoration's `facets` into `BuilderField`s to concat onto the anchor
 * surface. A leaf facet emits its real path as the rule `field`. A collection
 * facet contributes a **selector** field (carrying the `seed` array node the
 * picker inserts) and, when the array field isn't itself pickable, a non-pickable
 * **resolver** field so the seeded node's dotted `field` resolves its relation.
 */
export const describeFacets = (
  scope: ViewAt,
  decoration: Decoration,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const out: BuilderField[] = [];
  const surfaceOpts = surfaceOptionsWithLabels(decoration.labels, opts);
  const resolverFor = new Set<string>();
  for (const facet of decoration.facets) {
    if (facet.condition !== undefined) {
      // A preset: select it and its whole condition drops in as one atomic node.
      out.push({
        name: facetId(facet),
        label: facet.label ?? 'preset',
        icon: facet.icon,
        kind: 'String',
        isList: false,
        isBridge: false,
        operators: { field: [], date: [], array: [] },
        seed: presetSeed(facet),
      });
      continue;
    }
    const resolved = resolvePath(scope, facet.path);
    if (!resolved) continue;
    if (resolved.kind === 'leaf') {
      const field = buildLeafField(facet, resolved, surfaceOpts);
      if (field) out.push(field);
      continue;
    }
    if (resolved.kind === 'branch') {
      const id = facetId(facet);
      const isWhole = id === resolved.prefix;
      const needsDecor =
        isWhole &&
        surfaceOpts.labels !== undefined &&
        (facet.label === undefined || facet.icon === undefined);
      const branchHop = needsDecor
        ? describeFieldPath(scope, resolved.prefix, surfaceOpts.labels)?.hops.at(-1)
        : undefined;
      out.push({
        name: id,
        label: facet.label ?? branchHop?.label ?? resolved.prefix,
        icon: facet.icon ?? branchHop?.icon,
        kind: 'String',
        isList: false,
        isBridge: false,
        operators: { field: [], date: [], array: [] },
        seed: branchSeed(facet, resolved, surfaceOpts),
      });
      continue;
    }
    const id = facetId(facet);
    const isWhole = id === resolved.listPath;
    const needsDecor =
      isWhole &&
      surfaceOpts.labels !== undefined &&
      (facet.label === undefined || facet.icon === undefined);
    const wholeHop = needsDecor
      ? describeFieldPath(scope, resolved.listPath, surfaceOpts.labels)?.hops.at(-1)
      : undefined;
    out.push({
      name: id,
      label: facet.label ?? wholeHop?.label ?? resolved.elementLeaf ?? resolved.listField,
      icon: facet.icon ?? wholeHop?.icon,
      kind: facet.kind ?? 'String',
      isList: true,
      isBridge: false,
      relation: isWhole ? resolved.target : undefined,
      operators: { field: [], date: [], array: [] },
      seed: collectionSeed(scope, facet, surfaceOpts),
    });
    if (!isWhole && !resolverFor.has(resolved.listPath)) {
      resolverFor.add(resolved.listPath);
      const list = describeScopeFields(resolved.listOwner, surfaceOpts).find(
        (f) => f.name === resolved.listField,
      );
      if (list) out.push({ ...list, name: resolved.listPath, selectable: false, seed: undefined });
    }
  }
  return out;
};

/** Top-level fields a decoration consumes *wholesale* — a bare relation/field
 *  facet with no `where` and no deeper leaf. These are removed from the root
 *  selector so a moved thing lives in one place; `where`/deep facets leave their
 *  origin intact. */
export const consumedTopFields = (decoration: Decoration | undefined): Set<string> => {
  const consumed = new Set<string>();
  for (const facet of decoration?.facets ?? [])
    if (facet.path && !facet.where && !facet.path.includes('.')) consumed.add(facet.path);
  return consumed;
};

/** The target a facet's fixed `where` is matched under — the array field for a
 *  collection, the field path for a leaf. Facets sharing a target must have
 *  prefix-free fixed `where`s (see {@link validateDecoration}). */
const facetTarget = (scope: ViewAt, facet: Facet): string | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (!resolved) return undefined;
  return resolved.kind === 'collection' ? resolved.listPath : facet.path;
};

/**
 * The inverse of a facet: recognize a saved node as one of the decoration's facets
 * so `buildRoot` (and a renderer) collapses it back to the named entry. A leaf
 * matches on `field`; a collection matches when the node's leading condition block
 * equals the facet's fixed `where` (order/coercion-insensitive). Pure; `undefined`
 * when none matches.
 */
export const matchFacet = (
  scope: ViewAt,
  decoration: Decoration,
  node: Condition,
): Facet | undefined => {
  // `__facetId` (session meta, stripped before `value` emits) is the node's own
  // facet state: the facet's id when attached, `null` when detached to raw —
  // recognition suspends and the identity rows render as plain editable children —
  // and absent when the node is open to being searched, ingested and stamped.
  // The pin decides WHICH facet an ambiguous shape is — it never exempts the node
  // from being that shape. An edit that removes the identity must break the bind
  // honestly, so the pinned facet is structurally re-verified (against it alone,
  // stamp stripped so the check can't short-circuit); a stale or unresolvable
  // stamp falls through to the ordinary search.
  const stamped = (node as { __facetId?: unknown }).__facetId;
  if (stamped === null) return undefined;
  if (typeof stamped === 'string') {
    // Stamps are scope-qualified; one minted under another scope resolves to no
    // facet here and falls through to the ordinary search.
    const byId = decoration.facets.find((f) => scopedFacetId(scope, f) === stamped);
    if (byId) {
      const { __facetId: _f, ...bare } = node as Record<string, unknown>;
      if (matchFacet(scope, { ...decoration, facets: [byId] }, bare as Condition)) return byId;
    }
  }
  const rec = node as { field?: string; arrayOperator?: string; condition?: Condition };
  const children = groupChildren(node);
  const nodeKey = JSON.stringify(canonical(node));
  // Collection identities are subset-matched (order-tolerant); when several
  // facets' identities are contained in one block, the most specific wins.
  let best: Facet | undefined;
  let bestLead = -1;
  // A preset matches a node equal to its whole condition (coercion/order-insensitive)
  // once each variable slot takes the node's own value source — whole-node equality,
  // so it is the most specific claim and is settled before any path facet. Fewest
  // wildcard slots wins (a fixed `100` beats a variable on a `100` rule); an exact
  // tie — an ambiguous decoration, which validateDecoration reports — settles on
  // the id, so array order never decides which card a saved rule wears.
  let bestPreset: Facet | undefined;
  let bestPresetSlots = Number.POSITIVE_INFINITY;
  for (const facet of decoration.facets) {
    if (facet.condition === undefined) continue;
    const template = templateOf(facet);
    const slots = variableSlots(template);
    const filled = slots.length ? fillVariables(template, slots, node) : template;
    if (nodeKey !== JSON.stringify(canonical(filled))) continue;
    if (slots.length === 0) return facet;
    if (
      slots.length < bestPresetSlots ||
      (slots.length === bestPresetSlots && bestPreset && facetId(facet) < facetId(bestPreset))
    ) {
      bestPreset = facet;
      bestPresetSlots = slots.length;
    }
  }
  if (bestPreset) return bestPreset;
  for (const facet of decoration.facets) {
    if (facet.condition !== undefined) continue;
    const resolved = resolvePath(scope, facet.path);
    if (!resolved) continue;
    if (resolved.kind === 'leaf') {
      if (rec.field === facet.path && rec.arrayOperator === undefined) return facet;
      continue;
    }
    if (resolved.kind === 'branch') {
      // A branch is a group. Prefer the fixed `where` as identity; absent one, a
      // group whose leaf fields all sit under `prefix.` is the branch.
      if (!children) continue;
      const lead = whereConditions(facet.where);
      if (lead.length > 0) {
        // Identity is identity only when AND-ed: inside an `any` compound the
        // clause is a disjunct and means something else entirely — never a match.
        const conjoined = Array.isArray((node as { all?: Condition[] }).all);
        if (conjoined && isLeadingPrefix(lead, children)) return facet;
        continue;
      }
      const leaves = children.filter((c) => c && typeof c === 'object' && 'field' in c);
      if (
        leaves.length > 0 &&
        leaves.every((c) =>
          String((c as { field: string }).field).startsWith(`${resolved.prefix}.`),
        )
      )
        return facet;
      continue;
    }
    if (rec.field !== resolved.listPath) continue;
    // Recognition never crosses a model boundary: a multi-hop collection is a
    // picker seed only — the inner block is recognized natively at its own
    // scope by the model's facets, never by reaching down the chain from here.
    if (!collectionSingleHop(resolved)) continue;
    // Operators are editable defaults, not identity — only path + `where` count.
    const lead = whereConditions(facet.where);
    const destRec = rec.condition as { all?: Condition[]; any?: Condition[] } | undefined;
    // A fixed `where` is identity only when AND-ed, so the subset check below reads
    // `all` alone — an `any` group containing the where means something else.
    const destConds = destRec?.all ?? [];
    if (lead.length === 0) {
      // A whereless collection has no `where` block, so require the facet's OWN
      // marks to actually appear — otherwise any array node on this field would
      // mislabel as this facet. Marks, any of which suffices:
      //  - the element leaf among the group's conditions (flat legacy shape; the
      //    leaf may sit in whichever compound the toggle produced),
      //  - the element leaf inside a trailing rows group (the canonical shape —
      //    selector clauses leading, rows nested one level down),
      //  - a clause on a declared selector field (a picked-question-only rule has
      //    no answer leaf at all, yet is unmistakably this facet) — only where
      //    selectors apply, so a clause at the wrong hop level of a multi-hop
      //    facet never marks the node.
      // A whole-collection facet (no leaf, no selectors) has nothing to require.
      const leafName = resolved.elementLeaf?.split('.').pop();
      const valueNames =
        facet.typedValue && facet.selectors?.length
          ? [leafName, ...Object.values(facet.typedValue.types)].filter((n): n is string => !!n)
          : leafName
            ? [leafName]
            : [];
      const conds = rec.condition ? (groupChildren(rec.condition) ?? []) : [];
      const isLeafOn = (c: Condition) => {
        const field = c && typeof c === 'object' ? (c as { field?: unknown }).field : undefined;
        return typeof field === 'string' && valueNames.some((n) => matchesValueField(field, n));
      };
      const tail = conds[conds.length - 1];
      const tailRows = tail && typeof tail === 'object' ? (groupChildren(tail) ?? []) : [];
      const applies =
        !resolved.elementLeaf ||
        conds.some(isLeafOn) ||
        tailRows.some(isLeafOn) ||
        (selectorsApply(scope, facet) && conds.some((c) => isSelectorClause(facet, c)));
      if (applies && bestLead < 0) {
        best = facet;
        bestLead = 0;
      }
      continue;
    }
    if (isSubset(lead, destConds) && lead.length > bestLead) {
      best = facet;
      bestLead = lead.length;
    }
  }
  return best;
};

/**
 * Ingest pass: stamp every recognizable node with its facet's id — `__facetId`,
 * the node's own session facet state (id = attached; `null` = detached to raw;
 * absent = open to search). Stamping pins recognition by id for the session, so
 * a node's facet-hood can't silently re-derive differently as siblings change.
 * Already-stamped (including detached) nodes pass through untouched. Session
 * meta only: stripMeta drops the key before `value` emits, so a saved rule
 * always reloads via a fresh search. Stamps are scope-qualified. The walk
 * re-anchors at each array node's `condition` with the related model's own
 * facets; `filter` and aggregate windows carry no facet machinery.
 */
export const stampFacetIds = (
  condition: Condition,
  scope: ViewAt,
  decoration: Decoration,
): Condition => {
  if (!condition || typeof condition !== 'object') return condition;
  let next = { ...(condition as Record<string, unknown>) };
  const operator = groupOperator(condition);
  if (operator)
    next[operator] = (next[operator] as Condition[]).map((c) =>
      stampFacetIds(c, scope, decoration),
    );
  if ((operator !== undefined || 'arrayOperator' in next) && next.__facetId === undefined) {
    const facet = matchFacet(scope, decoration, next as Condition);
    if (facet) {
      if (!isPreset(facet))
        next = normalizeFacetShape(scope, facet, next as Condition) as Record<string, unknown>;
      next.__facetId = scopedFacetId(scope, facet);
    }
  }
  // Re-anchor after normalization so inner nodes stamp at final positions.
  if ('arrayOperator' in next && next.condition !== undefined) {
    const rel = listRelationScopeAt(scope, next.field as string | undefined);
    const scoped = rel
      ? scopedDecoration(decoration, rel.target.mapName, rel.target.modelName)
      : undefined;
    if (rel && scoped) next.condition = stampFacetIds(next.condition as Condition, rel.at, scoped);
  }
  return next as Condition;
};

/**
 * Ingest normalization into the canonical facet shape: identity clauses leading,
 * the user's rows in ONE trailing group — `{ all: [...where, ...selector clauses,
 * { all|any: rows }] }`. The rows group is the facet's editable surface (its
 * toggle and paths are real); the identity is a sibling, structurally outside
 * every user control, so no toggle can absorb it — the invariant the deleted
 * lockedGroupView used to fake with a view-time rewrite. A selector-backed facet's
 * picked clause (the survey question, the badge name) is identity the same way
 * its `where` would be: user data rather than decoration, but absorbing it into
 * an `any` corrupts the meaning identically. Legacy flat rules, hand/AI-authored
 * clause order, and the pre-0.23 nested-any toggle shape all land here; semantics
 * never change (`all` is order-independent and the wrap is a conjunction of one
 * group).
 */
const normalizeFacetShape = (scope: ViewAt, facet: Facet, node: Condition): Condition => {
  const lead = whereConditions(facet.where);
  const selectorFields = selectorsApply(scope, facet)
    ? (facet.selectors ?? []).map((s) => s.field)
    : [];
  if (lead.length === 0 && selectorFields.length === 0) return node;

  // Claim each identity clause (any position), wrap what remains as the rows
  // group. `undefined` = already canonical or not claimable — leave untouched.
  const canonicalize = (conds: Condition[]): Condition[] | undefined => {
    const rest = [...conds];
    const identity: Condition[] = [];
    for (const clause of lead) {
      const at = rest.findIndex((c) => sameConditions([clause], [c]));
      if (at < 0) return undefined;
      identity.push(...rest.splice(at, 1));
    }
    // The `where` block is mandatory identity; a selector clause is optional
    // (nothing picked yet is a legitimate state) and only the FIRST clause per
    // field hoists — a duplicate is an ordinary row the renderer must keep
    // visible, not a second hidden knob. Claiming is order-tolerant (a legacy
    // flat tree may hold the clause anywhere, including last) with one carve-out:
    // a trailing COMPOUND is the rows-group candidate, never a claimable clause.
    for (const field of selectorFields) {
      const at = rest.findIndex(
        (c, i) =>
          selectorClauseField(facet, c) === field &&
          !(i === rest.length - 1 && groupChildren(c) !== undefined),
      );
      if (at >= 0) identity.push(...rest.splice(at, 1));
    }
    // Nothing claimable (a selector-backed facet before any pick): the flat rows
    // group IS the surface, and its toggle is honest — leave it untouched.
    if (identity.length === 0) return undefined;
    const tail =
      rest.length === 1 && rest[0] && groupChildren(rest[0]) !== undefined
        ? rest[0]
        : ({ all: rest } as Condition);
    const next = [...identity, tail];
    const unchanged = next.length === conds.length && next.every((c, i) => c === conds[i]);
    return unchanged ? undefined : next;
  };

  // Branch group: identity is conjoined at the top of the group itself. Only an
  // `all` compound normalizes — inside `any`, the "identity" is a disjunct and
  // means something else entirely.
  const rec = node as Record<string, unknown>;
  if (Array.isArray(rec.all)) {
    const next = canonicalize(rec.all as Condition[]);
    return next ? ({ ...rec, all: next } as Condition) : node;
  }

  // Collection: the facet's block IS the node's own condition — recognition is
  // single-hop by construction, so there is never a chain to descend.
  const cond = rec.condition as { all?: Condition[] } | undefined;
  const cs = cond?.all;
  if (!cs) return node;
  const next = canonicalize(cs);
  return next ? ({ ...rec, condition: { ...cond, all: next } } as Condition) : node;
};

/**
 * Write a selector clause into a facet's group-shaped block, preserving the
 * canonical shape and the rows group's own operator. `value: null` removes the
 * clause; an array value writes an `in` clause (the multi-pick form of the
 * selector). This is the ONE write seam for selector dropdowns: an existing
 * clause is replaced at its position; a new clause lands in the identity block
 * ABOVE the rows group — never inside it — so a prior ALL/ANY toggle keeps
 * meaning what it said: `{ any: rows }` becomes `{ all: [clause, { any: rows }] }`,
 * not `{ any: [clause, ...rows] }`. Three things are never touched:
 *  - a disjunct: a same-field clause counts as the selector's own ONLY when
 *    conjoined — inside an `any` it means something else, so a write conjoins
 *    outside and the disjunct stays an honestly visible row;
 *  - the fixed `where`: the search starts after the where prefix, so identity
 *    the decoration owns can never be replaced or deleted through the dropdown,
 *    even when the where sits on a declared selector field;
 *  - the trailing rows group: a compound in the final position is the rows
 *    surface, never a claimable clause, even when its children are uniform on
 *    the selector field.
 * Writes go at the block the caller hands over — a branch group's own top, or a
 * single-hop collection node's `condition`. Multi-hop collections never reach
 * here ({@link selectorsApply}): their block lives down a traversal chain and
 * the builder offers no selector seam there.
 */
export const writeSelectorClause = (
  facet: Facet,
  condition: Condition | undefined,
  field: string,
  value: unknown,
): Condition => {
  const cond = condition ?? ({ all: [] } as Condition);
  const rec = cond as Record<string, unknown>;
  const key = groupOperator(cond);
  const children: Condition[] = key ? [...(rec[key] as Condition[])] : [];
  // The where prefix is off-limits: the selector's clause can only live after it.
  const whereLead = whereConditions(facet.where);
  const whereBlock =
    key === 'all' && whereLead.length > 0 && isLeadingPrefix(whereLead, children)
      ? whereLead.length
      : 0;
  const found =
    key === 'all'
      ? children.findIndex(
          (_c, i) => i >= whereBlock && selectorClauseAt(facet, children, i) === field,
        )
      : -1;

  if (value === null) {
    if (found < 0 || !key) return cond;
    children.splice(found, 1);
    // A whereless facet whose identity was just cleared may leave a lone rows
    // group behind — `{ all: [{ any: rows }] }` unwraps to `{ any: rows }`, so
    // the toggle surface is the group itself again.
    const only = children[0];
    if (
      key === 'all' &&
      children.length === 1 &&
      only &&
      groupChildren(only) !== undefined &&
      whereLead.length === 0 &&
      children.findIndex((_c, i) => selectorClauseAt(facet, children, i) !== undefined) < 0
    )
      return only;
    return { ...rec, [key]: children } as Condition;
  }

  // The dropdown's own semantics: one pick pins with `equals`, several with `in`.
  // Always a fresh leaf — the prior clause may be an `in` or a compound OR block,
  // and coercion stamping happens at emit.
  const clause = { field, operator: Array.isArray(value) ? 'in' : 'equals', value } as Condition;

  if (found >= 0) {
    // Replace at position — the canonical shape is preserved.
    children[found] = clause;
    return { ...rec, [key as string]: children } as Condition;
  }

  // An `any` group (or a non-group) is all rows — the clause must conjoin OUTSIDE
  // it. This is the second corruption entry point: appending INTO the group would
  // faithfully preserve an already-toggled `any` around the identity.
  if (key !== 'all') return { all: [clause, cond] } as Condition;

  // An `all` group: insert at the end of the present identity block (the fixed
  // `where` prefix, then existing selector clauses), and wrap whatever follows as
  // the one trailing rows group the canonical shape requires.
  let block = whereBlock;
  const seen = new Set<string>();
  while (block < children.length) {
    const nextField = selectorClauseAt(facet, children, block);
    if (nextField === undefined || seen.has(nextField)) break;
    seen.add(nextField);
    block += 1;
  }
  const identity = children.slice(0, block);
  const rest = children.slice(block);
  const tail =
    rest.length === 1 && rest[0] && groupChildren(rest[0]) !== undefined
      ? rest[0]
      : ({ all: rest } as Condition);
  return { ...rec, all: [...identity, clause, tail] } as Condition;
};

/**
 * Reject a decoration whose facets could collide on rehydration, whose `labels.paths`
 * name paths the lens doesn't show, or whose `labels.models` keys name unknown field
 * chains (or attach `values` to a 0-hop model key). Returns human-readable violations
 * (empty = valid): unresolvable or non-canonical paths, duplicate ids, a `defaultWhere`
 * whose length isn't the path's array-traversal count, and — the important one — two facets
 * on the same target whose fixed `where`s are not prefix-free (a rule authored under the
 * specific one would also match the general one). Facets resolve against the visits the
 * lens shows, and presets are gated in situ against the narrowed lens (`view.lens`).
 */
export const validateDecoration = (view: LensView, decoration: Decoration): string[] => {
  const root = viewRoot(view);
  const violations = validateFacetList(root, decoration.facets, '');
  for (const pathKey of Object.keys(decoration.labels?.paths ?? {})) {
    const described = describeFieldPath(root, pathKey);
    if (!described) {
      violations.push(`labels.paths['${pathKey}'] does not resolve against the lens`);
    } else if (described.jsonSubPath.length > 0) {
      violations.push(
        `labels.paths['${pathKey}'] points below a Json column ('${described.hops.at(-1)?.field}') — decorate the column instead`,
      );
    } else if (described.hops.at(-1)?.anchorPath !== pathKey) {
      violations.push(
        `labels.paths['${pathKey}'] is not in canonical dotted form ('${described.hops.at(-1)?.anchorPath}')`,
      );
    }
  }
  const { maps } = getLensRoot(view.lens);
  for (const [modelKey, decor] of Object.entries(decoration.labels?.models ?? {})) {
    const dot = modelKey.indexOf('.');
    const head = dot < 0 ? modelKey : modelKey.slice(0, dot);
    const colon = head.indexOf(':');
    const explicitMap = colon < 0 ? undefined : head.slice(0, colon);
    const modelName = colon < 0 ? head : head.slice(colon + 1);
    const suffix = dot < 0 ? [] : modelKey.slice(dot + 1).split('.');
    if (dot < 0) {
      if (decor?.values && Object.keys(decor.values).length > 0)
        violations.push(
          `labels.models['${modelKey}'] sets 'values' on a 0-hop model key — put 'values' on a field key instead`,
        );
      continue;
    }
    const candidateMaps = explicitMap
      ? own(maps, explicitMap)
        ? [explicitMap]
        : []
      : Object.keys(maps).filter((m) => modelOf(own(maps, m), modelName) !== undefined);
    if (candidateMaps.length === 0) continue;
    const validOnAny = candidateMaps.some((startMap) => {
      let curMap = startMap;
      let curModel = modelName;
      for (let i = 0; i < suffix.length; i++) {
        const segment = suffix[i];
        if (!segment) return false;
        const entry = fieldOf(own(maps, curMap), curModel, segment);
        if (!entry) return false;
        if (i < suffix.length - 1) {
          const target = relationTargetOf(entry, curMap);
          if (!target) return false;
          curMap = target.mapName;
          curModel = target.modelName;
        }
      }
      return true;
    });
    if (!validOnAny) {
      violations.push(
        `labels.models['${modelKey}'] does not match a field chain on model '${head}'`,
      );
    }
  }
  // models[...] lists validate at every element scope the runtime builds them in: each
  // visit of the model the lens reaches through a list relation.
  const models = Object.keys(decoration.models ?? {});
  const visits = models.length ? shownVisits(view, models) : [];
  for (const [scopeKey, facets] of Object.entries(decoration.models ?? {})) {
    const [mapPart, modelPart] = scopeKey.includes(':')
      ? scopeKey.split(':', 2)
      : [undefined, scopeKey];
    const matching = visits.filter(
      ({ visit }) =>
        visit.model === modelPart && (mapPart === undefined || visit.mapName === mapPart),
    );
    const bound = matching.filter((v) => v.throughList);
    if (!matching.length) {
      violations.push(`models['${scopeKey}'] does not bind to any model in the lens`);
      continue;
    }
    if (!bound.length) {
      violations.push(
        `models['${scopeKey}'] is never an element scope — no list relation the lens turns on reaches it`,
      );
      continue;
    }
    // One violation per message, naming every visit it holds at.
    const byMessage = new Map<string, { model: string; paths: string[] }>();
    for (const { scope, visit } of bound)
      for (const message of validateFacetList(scope, facets, '')) {
        const entry = byMessage.get(message) ?? {
          model: `${visit.mapName}:${visit.model}`,
          paths: [],
        };
        entry.paths.push(scope.at);
        byMessage.set(message, entry);
      }
    for (const [message, { model, paths }] of byMessage)
      violations.push(`models['${scopeKey}'] @ ${model} (${paths.join(', ')}): ${message}`);
  }
  return violations;
};

/** The visits the lens shows that can lead to a `models[...]` key's model; `throughList`
 *  marks one an array `condition` surface is built on — reached through a list relation.
 *  A branch whose model can't reach a wanted model on the schema at all is never walked
 *  (the lens shows a subset of the schema's relations). */
const shownVisits = (
  view: LensView,
  keys: string[],
): { scope: ViewAt; visit: ViewVisit; throughList: boolean }[] => {
  const wanted = (mapName: string, model: string) =>
    keys.some((k) => k === model || k === `${mapName}:${model}`);
  // Reverse reachability over the schema: models some relation path leads from to a wanted one.
  const { maps } = getLensRoot(view.lens);
  const edges: [string, string][] = [];
  const reaches = new Set<string>();
  for (const [mapName, map] of Object.entries(maps))
    for (const [model, entry] of Object.entries(map.models)) {
      if (wanted(mapName, model)) reaches.add(`${mapName}:${model}`);
      for (const field of Object.values(entry.fields)) {
        const target = relationTargetOf(field, mapName);
        if (target) edges.push([`${mapName}:${model}`, `${target.mapName}:${target.modelName}`]);
      }
    }
  for (let grew = true; grew; ) {
    grew = false;
    for (const [from, to] of edges)
      if (reaches.has(to) && !reaches.has(from)) {
        reaches.add(from);
        grew = true;
      }
  }
  const out: { scope: ViewAt; visit: ViewVisit; throughList: boolean }[] = [];
  const walk = (scope: ViewAt, throughList: boolean) => {
    const visit = visitOf(scope);
    if (!visit || !reaches.has(`${visit.mapName}:${visit.model}`)) return;
    out.push({ scope, visit, throughList });
    for (const [name, entry] of Object.entries(visit.fields))
      if (relationTargetOf(entry, visit.mapName)) walk(viewAt(scope, name), entry.isList === true);
  };
  walk(viewRoot(view), false);
  return out;
};

/** `node` as the engine meets it at `scope`: wrapped in the array rules that reach the
 *  scope's visit from the anchor (to-one hops fold into the array rule's dotted field).
 *  `undefined` for a scope not reached through a list (no array rule opens it). */
const encloseAt = (scope: ViewAt, node: Condition): Condition | undefined => {
  const scopeAnchorPath = anchorPathOf(scope);
  const hops = scopeAnchorPath ? scopeAnchorPath.split('.') : [];
  let at = viewRoot(scope.view);
  let pending: string[] = [];
  const arrays: string[] = [];
  for (const name of hops) {
    const hop = hopAt(at, name);
    if (!hop?.next) return undefined;
    pending.push(name);
    if (hop.entry.isList) {
      arrays.push(pending.join('.'));
      pending = [];
    }
    at = hop.next;
  }
  if (pending.length) return undefined;
  return arrays.reduceRight<Condition>(
    (inner, field) => ({ field, arrayOperator: 'any', condition: inner }) as Condition,
    node,
  );
};

/** Whether the field at a slot offers `option` at the visit the slot sits on — a sourced
 *  field's fetched set there, which the gate does not know. A field with no value set, an
 *  aggregate threshold or a slot the walk can't place offers anything. */
const slotOffers = (
  scope: ViewAt,
  template: Condition,
  path: RulePath,
  option: unknown,
): boolean => {
  if (typeof option !== 'string') return true;
  let at: ViewAt | undefined = scope;
  for (let i = 0; i < path.length && at; i++) {
    const seg = path[i];
    if (seg !== 'condition' && seg !== 'filter') continue;
    const owner = getNode(template, path.slice(0, i)) as { field?: string } | undefined;
    at = listRelationScopeAt(at, owner?.field)?.at;
  }
  const field = (getNode(template, path) as { field?: string; aggregate?: unknown } | undefined)
    ?.field;
  const leaf = getNode(template, path) as { aggregate?: unknown } | undefined;
  if (!at || !field || leaf?.aggregate !== undefined) return true;
  const segments = field.split('.');
  for (const seg of segments.slice(0, -1)) {
    at = hopAt(at, seg)?.next;
    if (!at) return true;
  }
  const allowed = describeScopeFields(at).find(
    (f) => f.name === segments[segments.length - 1],
  )?.enumValues;
  return !allowed || allowed.includes(option);
};

/** Whether the narrowed lens admits `rule` authored at `scope`. */
const admittedAt = (scope: ViewAt, rule: Condition): boolean => {
  const enclosed = encloseAt(scope, rule);
  return enclosed !== undefined && validateRuleInLens(enclosed, scope.view.lens).ok;
};

const validateFacetList = (scope: ViewAt, list: Facet[], prefix: string): string[] => {
  const violations: string[] = [];
  const ids = new Set<string>();
  const byTarget = new Map<string, { facet: Facet; lead: Condition[] }[]>();
  const presets: { name: string; template: Condition; slots: VariableSlot[] }[] = [];

  for (const facet of list) {
    if (facet.condition !== undefined) {
      // A preset must be a valid rule against the lens as it inserts (defaults
      // filled, open slots left open), and every curated option must be admitted
      // in its slot — the lens owns the allowed set, so it is asked directly.
      const id = facetId(facet);
      const name = facet.label ?? id;
      if (ids.has(id)) violations.push(`duplicate facet id '${id}'`);
      ids.add(id);
      if (facet.selectors?.length)
        violations.push(
          `preset '${name}' cannot carry 'selectors' — its editable slots are variables`,
        );
      if (facet.typedValue)
        violations.push(
          `preset '${name}' cannot carry 'typedValue' — 'typedValue' applies only to single-hop collection facets`,
        );
      if (!admittedAt(scope, presetSeed(facet)))
        violations.push(`preset '${name}' is not a valid rule against the lens`);
      const template = templateOf(facet);
      const slots = variableSlots(template);
      for (const slot of slots)
        for (const option of slot.variable.options ?? []) {
          const withOption = mapSlots(template, slots, (s) =>
            s === slot ? { value: option } : {},
          );
          if (!admittedAt(scope, withOption) || !slotOffers(scope, template, slot.path, option))
            violations.push(
              `preset '${name}' option ${JSON.stringify(option)} at '${(getNode(template, slot.path) as { field?: string }).field}' is not allowed by the lens`,
            );
        }
      // Two presets over one body whose slot sets cross (neither contains the
      // other) both match the same saved rules with equal rank — ambiguous. Nested
      // slot sets rank (fewer wins); equal sets are one id (reported above).
      for (const other of presets) {
        const mine = new Set(slots.map((s) => JSON.stringify(s.path)));
        const theirs = new Set(other.slots.map((s) => JSON.stringify(s.path)));
        const nested =
          [...mine].every((p) => theirs.has(p)) || [...theirs].every((p) => mine.has(p));
        if (nested) continue;
        const union = [...slots, ...other.slots].map((s) => s.path);
        if (sameConditions([maskAt(template, union)], [maskAt(other.template, union)]))
          violations.push(
            `presets '${other.name}' and '${name}' are ambiguous: one body, crossing variable slots — a saved rule would match both`,
          );
      }
      presets.push({ name, template, slots });
      continue;
    }
    const resolved = resolvePath(scope, facet.path);
    if (!resolved) {
      violations.push(`facet '${facet.path}' does not resolve against the lens`);
      continue;
    }
    // A leaf facet ignores `where`/`defaultWhere` (they are collection concepts) —
    // and a `where` still folds into its id while its BuilderField keeps `name:
    // path`, so two leaf facets on the same path with different wheres emit two
    // identical picker options. Reject it outright.
    if (resolved.kind === 'leaf' && (facet.where || facet.defaultWhere))
      violations.push(
        `leaf facet '${facet.path}' cannot carry 'where'/'defaultWhere' — those are collection concepts`,
      );
    if (facet.typedValue) {
      if (
        resolved.kind !== 'collection' ||
        !collectionSingleHop(resolved) ||
        resolved.elementLeaf?.includes('.')
      ) {
        violations.push(
          `facet '${facet.path}' 'typedValue' applies only to single-hop collection facets with a direct element value field`,
        );
      } else {
        if (!facet.selectors?.length)
          violations.push(`facet '${facet.path}' 'typedValue' requires at least one selector`);
        for (const [typeKey, fieldName] of Object.entries(facet.typedValue.types)) {
          const hop = hopAt(resolved.targetAt, fieldName);
          if (!hop || hop.target)
            violations.push(
              `facet '${facet.path}' 'typedValue' maps '${typeKey}' to '${fieldName}', which is not a value field of its elements`,
            );
        }
      }
    }
    if (facet.defaultWhere) {
      const need = arrayTraversalCount(scope, facet.path);
      if (facet.defaultWhere.length !== need)
        violations.push(
          `facet '${facet.path}' has ${facet.defaultWhere.length} traversal operator(s) but the path crosses ${need} array boundary(ies)`,
        );
    }
    const id = facetId(facet);
    if (ids.has(id)) violations.push(`duplicate facet id '${id}'`);
    ids.add(id);
    const target = facetTarget(scope, facet);
    if (target === undefined) continue;
    const group = byTarget.get(target) ?? [];
    group.push({ facet, lead: whereConditions(facet.where) });
    byTarget.set(target, group);
  }

  for (const [target, group] of byTarget)
    for (let i = 0; i < group.length; i++)
      for (let j = 0; j < group.length; j++)
        // An empty lead is a catch-all, not a prefix — stricter projections
        // coexist with it and win on rehydration (most-specific-wins).
        if (i !== j && group[i].lead.length > 0 && isLeadingPrefix(group[i].lead, group[j].lead)) {
          violations.push(
            `facets on '${target}' collide: '${group[i].facet.label ?? facetId(group[i].facet)}' is a leading prefix of '${group[j].facet.label ?? facetId(group[j].facet)}' — rehydration would be ambiguous`,
          );
          break;
        }

  // A catch-all facet (selector on a field) plus stricter projections (fixed
  // wheres on that field) is sanctioned: a pick that completes the stricter
  // facet's identity rehydrates as it — deterministic refinement, not collision.

  return violations.map((v) => `${prefix}${v}`);
};

/** Memoized hook form of {@link describeFacets} at the view's anchor. In dev, surfaces
 *  {@link validateDecoration} violations as a `console.warn` so the collision-free
 *  invariant is enforced by the API, not just the docs. */
export const useFacetFields = (
  view: LensView,
  decoration: Decoration | undefined,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: depend on option fields, not opts identity, so inline literals don't re-run the walk
  const fields = useMemo(
    () => (decoration ? describeFacets(viewRoot(view), decoration, opts) : []),
    [view, decoration, opts.targets, opts.positive, opts.labels],
  );
  useEffect(() => {
    if (!decoration || process.env.NODE_ENV === 'production') return;
    const violations = validateDecoration(view, decoration);
    if (violations.length)
      console.warn(`[rules-builder] invalid Decoration:\n- ${violations.join('\n- ')}`);
  }, [view, decoration]);
  return fields;
};
