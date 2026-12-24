import {
  ALL_KINDS,
  type ArrayOperator,
  type Bridge,
  createLens,
  type DateOperator,
  type FieldKind,
  type FieldMapEntry,
  getArrayOperators,
  getLensRoot,
  getOperatorsForKind,
  getValueShape,
  type Lens,
  type LensFieldMap,
  type LensNarrowing,
  lensVisit,
  type ModelNarrowing,
  type NarrowingDefaults,
  type Operator,
  type OperatorFamily,
  type PathProjection,
  type Positive,
  type ProjectLensOptions,
  pathSegments,
  projectLens,
  type RuleTarget,
  relationTargetOf,
  type SourceOption,
  type SourceValues,
  type ValidateRuleOptions,
  type ValueShape,
  walkLensPath,
} from '@inixiative/json-rules';
import type { ControlLabels } from './controlLabels';
import { type DecorationLabels, hopDecor, type PathHop } from './decor';
import type { OPERATOR_LABELS } from './operatorLabels';

export type RuleBuilderSource = {
  maps: Record<string, LensFieldMap>;
  bridges?: Bridge[];
  mapName: string;
  model: string;
  // Parent-less: the builder attaches the composed lens as the parent, so callers
  // pass only serializable narrowing data (no in-memory object graph). A list is a
  // chain, outermost first, each layer narrowing the one before. `sources` on the
  // narrowing's models declare table-backed option sets; their fetched values arrive
  // separately via `resolve(..., { sourceValues })`. The first layer is the first
  // narrowing over the base lens, so it is what turns relations on (`root.relations`,
  // `mapDefaults…models.M.relations`) — without it a rule reads the anchor's columns only.
  narrowing?: NarrowingLayer | readonly NarrowingLayer[];
};

/** One parent-less layer of a {@link RuleBuilderSource}'s narrowing. */
export type NarrowingLayer = Omit<LensNarrowing, 'parent'>;

const layersOf = (narrowing: RuleBuilderSource['narrowing']): readonly NarrowingLayer[] =>
  narrowing === undefined
    ? []
    : Array.isArray(narrowing)
      ? narrowing
      : [narrowing as NarrowingLayer];

export type ResolveOptions = { sourceValues?: readonly SourceValues[] };

/** Compose a serializable source into its narrowed lens — the gate. */
export const composeNarrowed = (source: RuleBuilderSource): Lens | LensNarrowing => {
  const lens = createLens({
    maps: source.maps,
    bridges: source.bridges,
    mapName: source.mapName,
    model: source.model,
  });
  return layersOf(source.narrowing).reduce<Lens | LensNarrowing>(
    (parent, layer) => ({ parent, ...layer }),
    lens,
  );
};

/** A {@link RuleBuilderSource} read off a lens by {@link builderSource}: one parent-less
 *  layer, its `root` spelling each path the lens shows. */
export type LensBuilderSource = Omit<RuleBuilderSource, 'narrowing' | 'bridges'> & {
  narrowing: { root: ModelNarrowing };
};

// What the projection shows at `path`, spelled as a narrowing node: its columns as picks, an
// enum's values as enumPicks, and each relation shown there as a child node. Bridges are left off.
const shownNode = (projection: PathProjection, path: string): ModelNarrowing => {
  const picks: string[] = [];
  const enumPicks: Record<string, readonly string[]> = {};
  const relations: Record<string, ModelNarrowing> = {};
  for (const [name, entry] of Object.entries(projection[path]?.fields ?? {})) {
    if (entry.kind === 'object') {
      const child = `${path}.${name}`;
      if (projection[child]) relations[name] = shownNode(projection, child);
      continue;
    }
    if (entry.kind === 'bridge') continue;
    picks.push(name);
    if (entry.kind === 'enum' && entry.values) enumPicks[name] = entry.values;
  }
  return {
    picks,
    ...(Object.keys(enumPicks).length ? { enumPicks } : {}),
    ...(Object.keys(relations).length ? { relations } : {}),
  };
};

/**
 * The serializable source a builder authors against, read off a lens path by path: the lens's
 * model-keyed surface (`projectLens(…, { by: 'model' })`, `sourceValues` folded onto it) and one
 * layer whose `root` spells, at each path the lens shows, exactly the columns, enum values and
 * relations it shows there. Composed ({@link composeNarrowed}), it gates each path as the lens
 * does: a column one path shows is not offered at another visit of the same model. It ships no
 * clamp — no `where` reaches the client — and no bridge.
 */
export const builderSource = (
  lens: Lens | LensNarrowing,
  options: ProjectLensOptions = {},
): LensBuilderSource => {
  const { maps, mapName, model } = projectLens(lens, { ...options, by: 'model' });
  return {
    maps,
    mapName,
    model,
    narrowing: { root: shownNode(projectLens(lens, options), getLensRoot(lens).model) },
  };
};

// `node` with every relation `spelled` names turned on beneath it, hop by hop, and nothing else
// of `spelled` (its picks, omits and clamps stay in its own layer).
const turnOn = (node: ModelNarrowing, spelled: ModelNarrowing['relations']): ModelNarrowing => {
  if (!spelled || Object.keys(spelled).length === 0) return node;
  const relations: Record<string, ModelNarrowing> = { ...node.relations };
  for (const [name, child] of Object.entries(spelled))
    relations[name] = turnOn(relations[name] ?? {}, child.relations);
  return { ...node, relations };
};

/**
 * The source with every relation turned on in its first layer, merged over what that layer
 * already says: every model's relations at the model defaults — json-rules grows them as a
 * tree from the anchor and each spelled path, each model at its nearest reach — and the
 * anchor's own relations spelled at the root, so the record's every relation is on there (a
 * self-relation included, which the tree would not reach again). Every path a later layer
 * spells under `root.relations` is spelled under the first layer's too, so a later layer can
 * restate a hop past the tree's reach. The posture of a raw record, and of a first-layer grant;
 * later layers still narrow it.
 */
export const withAllRelations = (source: RuleBuilderSource): RuleBuilderSource => {
  const base = createLens({
    maps: source.maps,
    bridges: source.bridges,
    mapName: source.mapName,
    model: source.model,
  });
  const [first = {}, ...rest] = layersOf(source.narrowing);
  const anchor: Record<string, ModelNarrowing> = {};
  for (const [name, entry] of Object.entries(
    base.maps[source.mapName]?.models[source.model]?.fields ?? {},
  ))
    if (relationTargetOf(entry, source.mapName)) anchor[name] = {};
  const mapDefaults: Record<string, NarrowingDefaults> = { ...first.mapDefaults };
  for (const [mapName, map] of Object.entries(base.maps))
    for (const [modelName, model] of Object.entries(map.models)) {
      const relations: Record<string, ModelNarrowing> = {};
      for (const [name, entry] of Object.entries(model.fields))
        if (relationTargetOf(entry, mapName)) relations[name] = {};
      if (Object.keys(relations).length === 0) continue;
      const defaults = mapDefaults[mapName] ?? {};
      const own = defaults.models?.[modelName] ?? {};
      mapDefaults[mapName] = {
        ...defaults,
        models: {
          ...defaults.models,
          [modelName]: { ...own, relations: { ...relations, ...own.relations } },
        },
      };
    }
  const root = rest.reduce((node, later) => turnOn(node, later.root?.relations), {
    ...first.root,
    relations: { ...anchor, ...first.root?.relations },
  } as ModelNarrowing);
  const layer = { ...first, root, mapDefaults };
  return { ...source, narrowing: rest.length ? [layer, ...rest] : layer };
};

/** One visit a view shows: the model it sits on and its fields as the lens exposes them
 *  there — a relation only where it is turned on. */
export type ViewVisit = { mapName: string; model: string; fields: Record<string, FieldMapEntry> };

/**
 * A narrowed lens as the builder reads it. `lens` is the gate: every rule is validated,
 * coerced and described against it, never against a projected surface (a surface is a bare
 * lens, which turns no relation on). `visit(at)` is the visit at a dotted path from the
 * anchor model (`User`, `User.orders`), `undefined` where the lens shows none — so a field
 * list read off a visit is exactly what the lens shows on that path.
 */
export type LensView = {
  lens: Lens | LensNarrowing;
  mapName: string;
  model: string;
  visit: (at: string) => ViewVisit | undefined;
};

/** A scope of a view: the visit at `at`, a key of `view.visit`. */
export type ViewAt = { view: LensView; at: string };

// Rejects empty paths, leading/trailing dots, consecutive dots, unquoted brackets, and
// newlines inside quotes while accepting dotted names, bridge segments, and Json bracket keys.
const VALID_FIELD_PATH = /^[^.[\]]+(?:\.[^.[\]]+|\[(?:\d+|"[^"\r\n]*"|'[^'\r\n]*')\])*$/;
const isValidFieldPath = (path: string): boolean =>
  typeof path === 'string' && VALID_FIELD_PATH.test(path);

// Canonical dotted relation path (no brackets, no leading/trailing/double dots).
const CANONICAL_DOTTED_PATH = /^[^.[\]]+(?:\.[^.[\]]+)*$/;

/** A view over a lens or narrowing: each visit resolved on demand by json-rules' `lensVisit`
 *  (the gate's own rules, nothing enumerated) and kept. `sourceValues` attach each sourced
 *  field's fetched options at its path. */
export const createView = (lens: Lens | LensNarrowing, opts: ResolveOptions = {}): LensView => {
  const { mapName, model } = getLensRoot(lens);
  const visits = new Map<string, ViewVisit | undefined>();
  const visit = (at: string): ViewVisit | undefined => {
    if (visits.has(at)) return visits.get(at);
    let shown: ReturnType<typeof lensVisit> = null;
    if (at === model) {
      shown = lensVisit(lens, '', { sourceValues: opts.sourceValues });
    } else if (at.startsWith(`${model}.`)) {
      const relationPath = at.slice(model.length + 1);
      if (CANONICAL_DOTTED_PATH.test(relationPath))
        shown = lensVisit(lens, relationPath, { sourceValues: opts.sourceValues });
    }
    const out = shown
      ? { mapName: shown.mapName, model: shown.model, fields: shown.fields }
      : undefined;
    visits.set(at, out);
    return out;
  };
  return { lens, mapName, model, visit };
};

/**
 * Resolve a serializable source (+ optional fetched `sourceValues`) to the view the builder
 * reads: the narrowed lens (the gate) and its path projection, each sourced field's fetched
 * options attached at its own path. The gate knows no fetched set — a node's value is held
 * to the fetched options of the visit it sits on by the builder (`value.valid`, folded into
 * `valid`), since json-rules takes no per-path `sourceValues` on the gate.
 */
export const resolve = (source: RuleBuilderSource, opts: ResolveOptions = {}): LensView =>
  createView(composeNarrowed(source), opts);

/**
 * The view of a raw record: every column, and every relation turned on at the model defaults
 * ({@link withAllRelations}) — the tree json-rules grows from them, each model at its nearest
 * reach. What a permission or transition gates is the record itself, not a narrowed lens.
 */
export const rawView = (source: Omit<RuleBuilderSource, 'narrowing'>): LensView =>
  createView(
    composeNarrowed(
      withAllRelations({
        maps: source.maps,
        bridges: source.bridges,
        mapName: source.mapName,
        model: source.model,
      }),
    ),
  );

/** What `validateRule` judges a rule by, whatever its target: the narrowed lens's root, as
 *  json-rules' `describeRule` passes it, and the surface's `positive` gate. */
export const ruleContextOf = (
  lens: Lens | LensNarrowing,
  { positive, rowKey }: SurfaceOptions,
): Omit<ValidateRuleOptions, 'target'> => {
  const root = getLensRoot(lens);
  return { map: root, mapName: root.mapName, model: root.model, positive, rowKey };
};

/** The anchor's scope. */
export const viewRoot = (view: LensView): ViewAt => ({ view, at: view.model });

/** The scope `path` (dotted relation names) below `scope`. */
export const viewAt = (scope: ViewAt, path: string): ViewAt =>
  path ? { view: scope.view, at: `${scope.at}.${path}` } : scope;

/** The visit a scope sits on, `undefined` where the lens shows none. */
export const visitOf = (scope: ViewAt): ViewVisit | undefined => scope.view.visit(scope.at);

export type BuilderField = {
  name: string;
  label: string;
  /** Optional display glyph, carried from a {@link Decoration} hoisted entry. */
  icon?: string;
  kind: FieldKind;
  isList: boolean;
  relation?: { mapName: string; modelName: string };
  isBridge: boolean;
  operators: { field: Operator[]; date: DateOperator[]; array: ArrayOperator[] };
  /** A hoisted collection entry seeds this whole `Condition` on select (an array
   *  node with a pre-filled `where`/operator) instead of the default `{field}` rule.
   *  Set by {@link Decoration}; absent for ordinary and leaf-hoisted fields. */
  seed?: import('@inixiative/json-rules').Condition;
  /** False for a hoist *resolver* field — present only so a seeded array node's
   *  dotted `field` resolves its relation, never offered in the picker. */
  selectable?: boolean;
  /** The surface's option set verbatim — a grouped source's options carry their
   *  partition keys in `groups` (index-aligned with `groupBy`). `enumValues`/
   *  `enumLabels` stay the flattened view for renderers that don't partition. */
  options?: readonly SourceOption[];
  /** The source's partition axes (dotted paths on this model, json-rules 2.18) —
   *  a sibling clause on an axis pins this field's options to that partition. */
  groupBy?: readonly string[];
  /** Present for enums and pseudo-enums (value-bearing fields) → render a select. */
  enumValues?: readonly string[];
  /** Human-readable labels for enum/sourced option values (value → label). */
  enumLabels?: Record<string, string>;
  /** A `Json` column: no declared sub-fields, but the kernel resolves a dotted JSON
   *  path on the operand — a renderer may let the user append a freeform sub-path. */
  acceptsSubPath?: boolean;
};

/** A column that holds one value: what a path names, a sort orders by and an aggregate reads. */
export const isValueColumn = (field: BuilderField): boolean =>
  !field.relation && !field.isList && !field.seed;

export type SurfaceOptions = {
  targets?: RuleTarget[];
  /** A `where` that may read positive conditions only (json-rules `validateRule({ positive })`,
   *  e.g. an entitlement's narrowing): only operators that can't hold on a missing value, and no
   *  array, aggregate or `if` rule. `'guardedExclusions'` also offers `notEquals` and `notIn` on
   *  the row's own columns, valid with an `exists` on the column in the rule's outer `all`. */
  positive?: Positive;
  /** With `positive`: the key column of a row (json-rules `validateRule({ rowKey })`), beside
   *  whose `exists` a null check on that row is positive (`id`, `org.id` for `org.deletedAt`). */
  rowKey?: string;
  /** Structured field, path, model, and value decor ({@link DecorationLabels}). */
  labels?: DecorationLabels;
  /** Operator labels by operator name, over {@link OPERATOR_LABELS}. */
  operatorLabels?: Partial<Record<keyof typeof OPERATOR_LABELS, string>>;
  /** Control choice labels by table, over {@link CONTROL_LABELS}. */
  controlLabels?: { [Table in keyof ControlLabels]?: Partial<ControlLabels[Table]> };
};

const KNOWN_KINDS = new Set<string>(ALL_KINDS);

// Unknown (non-Prisma) types fall back to String so the field still gets operators.
export const fieldKindOf = (entry: FieldMapEntry): FieldKind =>
  entry.kind === 'enum'
    ? 'Enum'
    : KNOWN_KINDS.has(entry.type)
      ? (entry.type as FieldKind)
      : 'String';

/** The target model and scope of a (possibly dotted) list relation the lens shows from `scope`. */
export const listRelationScopeAt = (
  scope: ViewAt,
  path: string | undefined,
): { target: { mapName: string; modelName: string }; at: ViewAt } | undefined => {
  if (!path) return undefined;
  const segments = path.split('.');
  let at = scope;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const visit = visitOf(at);
    if (!visit || !Object.hasOwn(visit.fields, seg)) return undefined;
    const entry = visit.fields[seg];
    const target = relationTargetOf(entry, visit.mapName);
    if (!target) return undefined;
    at = viewAt(at, seg);
    if (i === segments.length - 1) return entry.isList ? { target, at } : undefined;
  }
  return undefined;
};

const supportedByAllTargets = (
  op: Operator | DateOperator | ArrayOperator,
  targets: RuleTarget[] | undefined,
  perTarget: (t: RuleTarget) => readonly (Operator | DateOperator | ArrayOperator)[],
): boolean => {
  if (!targets || targets.length === 0) return true;
  return targets.every((t) => perTarget(t).includes(op));
};

const fieldAndDateOperators = (
  kind: FieldKind,
  targets: RuleTarget[] | undefined,
  positive: Positive = false,
): { field: Operator[]; date: DateOperator[] } => {
  const base = getOperatorsForKind(kind, undefined, { positive });
  const field = base.field.filter((op) =>
    supportedByAllTargets(op, targets, (t) => getOperatorsForKind(kind, t).field),
  );
  const date = base.date.filter((op) =>
    supportedByAllTargets(op, targets, (t) => getOperatorsForKind(kind, t).date),
  );
  return { field, date };
};

// Under `positive` an array rule is refused whole (json-rules: it can hold on a missing list).
const arrayOperators = (
  targets: RuleTarget[] | undefined,
  positive: Positive = false,
): ArrayOperator[] =>
  positive
    ? []
    : getArrayOperators().filter((op) =>
        supportedByAllTargets(op, targets, (t) => getArrayOperators(t)),
      );

// Prefer labels from the surface's `options` (json-rules folds a sourced field's
// value→label there); explicit `FieldDecor.values` overrides win (e.g. human
// labels for enum values, which json-rules surfaces as label === value).
const mergeOptionLabels = (
  options: readonly { value: string; label?: string }[] | undefined,
  overrides: Record<string, string> | undefined,
): Record<string, string> | undefined => {
  const fromOptions = options?.reduce<Record<string, string>>((acc, o) => {
    if (o.label !== undefined && o.label !== o.value) acc[o.value] = o.label;
    return acc;
  }, {});
  const merged = { ...fromOptions, ...overrides };
  return Object.keys(merged).length ? merged : undefined;
};

/** The operator sets a non-relation field of `kind` offers, intersected across
 *  `targets`. Exposed so a hoist can recompute them when it overrides a leaf's
 *  kind (e.g. an untyped EAV `value` column declared as `Int`). */
export const operatorsForKind = (
  kind: FieldKind,
  targets?: RuleTarget[],
  positive: Positive = false,
): BuilderField['operators'] => ({
  ...fieldAndDateOperators(kind, targets, positive),
  array: [] as ArrayOperator[],
});

/** The operator set for a value whose kind is undeclared — every operator the catalog
 *  offers to any kind, intersected across `targets`. Offered below a `Json` column's
 *  boundary: json-rules resolves nothing under the column, so no kind-specific
 *  narrowing applies there and the kernel compares the traversed value untyped (a
 *  mismatch is an ordinary non-match, not an authoring error). */
export const genericOperators = (
  targets?: RuleTarget[],
  positive: Positive = false,
): BuilderField['operators'] => {
  const field = new Set<Operator>();
  const date = new Set<DateOperator>();
  for (const kind of ALL_KINDS) {
    const ops = fieldAndDateOperators(kind, targets, positive);
    for (const op of ops.field) field.add(op);
    for (const op of ops.date) date.add(op);
  }
  return { field: [...field], date: [...date], array: [] as ArrayOperator[] };
};

/** The scope's dotted path below the lens anchor (`''` at the anchor): `User.orders` → `orders`. */
export const anchorPathOf = (scope: ViewAt): string =>
  scope.at === scope.view.model ? '' : scope.at.slice(scope.view.model.length + 1);

/** The relation hops from the lens anchor down to `scope` (`[]` at the anchor). */
export const anchorHopsOf = (scope: ViewAt): readonly PathHop[] => {
  const scopeAnchorPath = anchorPathOf(scope);
  if (!scopeAnchorPath || !CANONICAL_DOTTED_PATH.test(scopeAnchorPath)) return [];
  const walked = walkLensPath(scope.view.lens, scopeAnchorPath);
  return walked.outcome === 'resolved' ? walked.hops : [];
};

/** The selectable fields at one scope of a view — exactly what the lens shows on that path.
 *  Field, relation, icon, and value decor resolve through {@link DecorationLabels}:
 *  `paths[anchorPath]` → longest model-rooted suffix in `models` → target model in `models`. */
export const describeScopeFields = (scope: ViewAt, opts: SurfaceOptions = {}): BuilderField[] => {
  const visit = visitOf(scope);
  if (!visit) return [];
  const hops: PathHop[] | undefined = opts.labels ? [...anchorHopsOf(scope)] : undefined;
  const targetIndex = hops ? hops.length : 0;
  // why: json-rules takes a guarded exclusion on the row's own columns only
  const positive = opts.positive && anchorPathOf(scope) ? 'strict' : opts.positive;
  const out: BuilderField[] = [];
  for (const [name, entry] of Object.entries(visit.fields)) {
    const relation = relationTargetOf(entry, visit.mapName) ?? undefined;
    const isList = entry.isList === true;
    const kind = fieldKindOf(entry);
    let decor: ReturnType<typeof hopDecor> | undefined;
    if (hops && opts.labels) {
      hops[targetIndex] = { mapName: visit.mapName, model: visit.model, field: name };
      decor = hopDecor(opts.labels, hops, targetIndex, relation, !relation);
    }

    const operators = relation
      ? {
          field: [] as Operator[],
          date: [] as DateOperator[],
          array: isList ? arrayOperators(opts.targets, positive) : [],
        }
      : {
          ...fieldAndDateOperators(kind, opts.targets, positive),
          array: [] as ArrayOperator[],
        };

    out.push({
      name,
      label: decor?.label ?? name,
      icon: decor?.icon,
      kind,
      isList,
      isBridge: entry.kind === 'bridge',
      relation,
      operators,
      options: entry.options,
      groupBy: entry.groupBy,
      enumValues: entry.options?.map((o) => o.value) ?? entry.values,
      enumLabels: relation ? undefined : mergeOptionLabels(entry.options, decor?.valueLabels),
      acceptsSubPath: kind === 'Json',
    });
  }
  return out;
};

export type FieldPathHop = {
  /** The scope this hop reads from. */
  scope: ViewAt;
  mapName: string;
  model: string;
  field: string;
  /** Canonical dotted path from the lens anchor (`'orders'`, `'orders.account'`, `'orders.account.name'`). */
  anchorPath: string;
  entry: FieldMapEntry;
  /** Relation target for relation/bridge hops; absent for scalar/enum/Json columns. */
  relation?: { mapName: string; modelName: string };
  /** Display label for this hop on its own (`undefined` when undecorated). May differ from
   *  `FieldPathSpan.label` when a longer leaf-first span compacts this hop with a later one. */
  label?: string;
  icon?: string;
};

export type FieldPathSpan = {
  /** The hop(s) covered by this compacted breadcrumb unit (1 hop normally, 2+ when a multi-hop key compacted them). */
  hops: readonly FieldPathHop[];
  /** Display label for this span, or `undefined` when undecorated (always 1 hop when undecorated). */
  label?: string;
  icon?: string;
};

export type FieldPathDescription = {
  /** Resolved individual hops starting from `scope` along `path`. Each hop carries its canonical `anchorPath`. */
  hops: readonly FieldPathHop[];
  /** Right-to-left (leaf-first) compacted spans covering `hops`. */
  spans: readonly FieldPathSpan[];
  /** Tail segments below a `Json` column (`[]` for non-Json paths or a bare Json column). */
  jsonSubPath: readonly string[];
  /** Compacted breadcrumb labels: each span's `label ?? span.hops[0].field`, followed by `jsonSubPath`. */
  labels: readonly string[];
};

/**
 * Resolve `path` (dotted, from `scope`) through the lens via json-rules' `walkLensPath`,
 * attach each hop's display decor from `labels` (`paths` → longest model-rooted suffix in
 * `models` → target model in `models`), and compact multi-hop matches right-to-left (leaf-first)
 * into `spans` and `labels`.
 *
 * Returns `undefined` where the path is malformed or the lens doesn't show it (unknown field,
 * relation left off, segment past a non-Json scalar). Paths below a `Json` column resolve at
 * the column with the remaining keys in `jsonSubPath`. Hops start at `scope`, while each hop
 * carries its canonical `anchorPath` from the lens anchor.
 */
export const describeFieldPath = (
  scope: ViewAt,
  path: string,
  labels?: DecorationLabels,
): FieldPathDescription | undefined => {
  if (!isValidFieldPath(path)) return undefined;
  if (!visitOf(scope)) return undefined;
  const scopeAnchorPath = anchorPathOf(scope);
  const anchorHopOffset = scopeAnchorPath ? pathSegments(scopeAnchorPath).length : 0;
  const pathFromAnchor = scopeAnchorPath ? `${scopeAnchorPath}.${path}` : path;
  const walked = walkLensPath(scope.view.lens, pathFromAnchor);
  if (walked.outcome !== 'resolved') return undefined;
  if (walked.hops.length <= anchorHopOffset) return undefined;

  const root = viewRoot(scope.view);
  const hops: FieldPathHop[] = [];
  const spanStartIndices: number[] = [];

  for (
    let anchorHopIndex = anchorHopOffset;
    anchorHopIndex < walked.hops.length;
    anchorHopIndex++
  ) {
    const walkedHop = walked.hops[anchorHopIndex];
    const hopScopePath = walkedHop.relPath.join('.');
    const anchorPath = hopScopePath ? `${hopScopePath}.${walkedHop.field}` : walkedHop.field;
    const hopScope = viewAt(root, hopScopePath);
    const entry = visitOf(hopScope)?.fields[walkedHop.field] ?? walkedHop.entry;
    const relation = relationTargetOf(entry, walkedHop.mapName) ?? undefined;
    const decor = labels ? hopDecor(labels, walked.hops, anchorHopIndex, relation) : undefined;
    hops.push({
      scope: hopScope,
      mapName: walkedHop.mapName,
      model: walkedHop.model,
      field: walkedHop.field,
      anchorPath,
      entry,
      ...(relation ? { relation } : {}),
      ...(decor?.label !== undefined ? { label: decor.label } : {}),
      ...(decor?.icon !== undefined ? { icon: decor.icon } : {}),
    });
    spanStartIndices.push(decor ? decor.spanStartIndex : anchorHopIndex);
  }

  const reversedSpans: FieldPathSpan[] = [];
  for (let i = hops.length - 1; i >= 0; ) {
    const hop = hops[i];
    const spanStartInScope = Math.max(spanStartIndices[i] - anchorHopOffset, 0);
    reversedSpans.push({
      hops: hops.slice(spanStartInScope, i + 1),
      ...(hop.label !== undefined ? { label: hop.label } : {}),
      ...(hop.icon !== undefined ? { icon: hop.icon } : {}),
    });
    i = spanStartInScope - 1;
  }
  const spans = reversedSpans.reverse();

  return {
    hops,
    spans,
    jsonSubPath: walked.jsonSubPath,
    labels: [...spans.map((s) => s.label ?? s.hops[0].field), ...walked.jsonSubPath],
  };
};

/** The field a dotted path ends on, named by the whole path. */
export const builderFieldAt = (
  scope: ViewAt,
  path: string,
  opts?: SurfaceOptions,
): BuilderField | undefined => {
  const described = describeFieldPath(scope, path);
  const hop = described?.hops.at(-1);
  if (!hop || described?.jsonSubPath.length) return undefined;
  const field = describeScopeFields(hop.scope, opts).find((f) => f.name === hop.field);
  return field && { ...field, name: path };
};

export const valueShapeForOperator = (
  operator: Operator | DateOperator | ArrayOperator,
  family: OperatorFamily,
): ValueShape => getValueShape(operator, family);

/** {@link valueShapeForOperator} for an operator that may not be in the catalog — a
 *  persisted rule from an older engine, or a decoration typo. `undefined` instead of
 *  the throw, so a setter or a shape read can treat it as "shape unknown" and still
 *  build the node. */
export const knownValueShape = (
  operator: string,
  family: OperatorFamily,
): ValueShape | undefined => {
  try {
    return getValueShape(operator, family);
  } catch {
    return undefined;
  }
};

/** Shapes a single operand can move between untouched: a scalar, an ordered scalar,
 *  a substring and a pattern are all one bare value, so `equals -> greaterThan` or
 *  `equals -> contains` keeps what the user typed. A date value, a date window, a
 *  range, a list and a day list each hold a different thing. */
const INTERCHANGEABLE_SHAPES: ReadonlySet<ValueShape> = new Set([
  'scalar',
  'ordered',
  'string',
  'pattern',
]);

/** The class of operand an operator carries — two operators of the same class accept
 *  each other's value. `undefined` for an operator the catalog does not know (a
 *  persisted legacy rule), which a caller should read as "leave the operand alone". */
export const operandClass = (operator: string, family: OperatorFamily): string | undefined => {
  const shape = knownValueShape(operator, family);
  if (shape === undefined) return undefined;
  return INTERCHANGEABLE_SHAPES.has(shape) ? 'scalar' : shape;
};
