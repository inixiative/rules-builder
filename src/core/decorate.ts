import { type Condition, coerceRule, type Lens, type LensNarrowing } from '@inixiative/json-rules';
import { groupChildren, groupOperator, isRequiredSubCondition, mapSubConditions } from './tree';

type Rec = Record<string, unknown>;
const isObj = (c: unknown): c is Rec => typeof c === 'object' && c !== null;

const TRANSIENT_GROUP_KEY = '__transientGroup';
const EMPTY_CONDITION: Condition = { all: [] };

const isTransientGroup = (node: Condition): boolean =>
  isObj(node) && (node as Rec)[TRANSIENT_GROUP_KEY] === true;

const isEmptyGroupOf = (node: Condition, operator: 'all' | 'any'): boolean =>
  groupOperator(node) === operator && (groupChildren(node)?.length ?? 0) === 0;

/**
 * A compound's non-structural keys (`error`, `__groupId`, any future meta) — carry
 * these verbatim whenever a group is rebuilt around new children, so no rewrite
 * silently sheds an annotation.
 */
export const groupMeta = (node: Condition): Record<string, unknown> => {
  if (!isObj(node)) return {};
  const { all: _all, any: _any, ...rest } = node as Rec;
  return rest;
};

export const switchGroupOperator = (node: Condition, kind: 'all' | 'any'): Condition => {
  if (!isObj(node)) throw new Error('switchGroupOperator: not a compound');
  const children = groupChildren(node);
  if (!children) throw new Error('switchGroupOperator: node is not an all/any compound');
  return { [kind]: children, ...groupMeta(node) } as Condition;
};

/** Internal editor-only transient empty group created by UI actions (`addGroup`, `addElse`,
 *  untouched optional sub-conditions). Stripped by `stripMeta` on emission and dropped by
 *  `trimEmptyGroups` whenever it has no kept children. */
export const transientEmptyGroup = (): Condition =>
  ({ all: [], [TRANSIENT_GROUP_KEY]: true }) as unknown as Condition;

/** Internal: mark non-root empty `all` groups inside a blank-builder `empty` scaffold as
 *  transient empty groups (preserving semantic `{ any: [] }` and required sub-conditions). */
export const markTransientEmptyGroups = (node: Condition, isRoot = true): Condition => {
  if (!isObj(node)) return node;
  const rec = node as Rec;
  const operator = groupOperator(node);
  if (operator) {
    const rawChildren = rec[operator] as Condition[];
    let childrenChanged = false;
    const children = rawChildren.map((c) => {
      const marked = markTransientEmptyGroups(c, false);
      if (marked !== c) childrenChanged = true;
      return marked;
    });
    const allChildrenTransient = children.every(isTransientGroup);
    const markSelf =
      allChildrenTransient &&
      !isTransientGroup(node) &&
      (operator === 'all' ? !isRoot : children.length > 0);
    if (!childrenChanged && !markSelf) return node;
    const next: Rec = { ...rec, [operator]: children };
    if (markSelf) next[TRANSIENT_GROUP_KEY] = true;
    return next as Condition;
  }
  return mapSubConditions(node, (sub, key) =>
    markTransientEmptyGroups(sub, isRequiredSubCondition(rec, key)),
  );
};

const trimNode = (node: Condition): Condition | undefined => {
  if (!isObj(node)) return node;
  const rec = node as Rec;
  const operator = groupOperator(node);
  if (!operator) {
    return mapSubConditions(node, (sub, key) => {
      const trimmed = trimNode(sub);
      if (isRequiredSubCondition(rec, key)) return trimmed ?? EMPTY_CONDITION;
      if (trimmed === undefined || isEmptyGroupOf(trimmed, 'all')) return undefined;
      return trimmed;
    });
  }
  const rawChildren = rec[operator] as Condition[];
  const kept: Condition[] = [];
  let changed = false;
  for (const child of rawChildren) {
    const trimmed = trimNode(child);
    // Drop transient empty groups and redundant empty groups (`all: []` in `all`, `any: []` in
    // `any`); preserve semantic empty groups (`any: []` in `all`, `all: []` in `any`).
    if (trimmed === undefined || isEmptyGroupOf(trimmed, operator)) {
      changed = true;
      continue;
    }
    if (trimmed !== child) changed = true;
    kept.push(trimmed);
  }
  if (kept.length === 0 && isTransientGroup(node)) return undefined;
  return changed ? ({ [operator]: kept, ...groupMeta(node) } as Condition) : node;
};

export const trimEmptyGroups = (node: Condition): Condition | undefined => {
  const trimmed = trimNode(node);
  if (trimmed === undefined || isEmptyGroupOf(trimmed, 'all')) return undefined;
  return trimmed;
};

// Removes editor metadata deeply. Convention: internal/meta keys are `__`-prefixed
// (`_` alone marks an unused binding, not a value); stripping on the `_` prefix
// covers both and keeps this artifact-agnostic — usable on any tree (conditions,
// maps, lenses, …).
export const stripMeta = <T>(node: T): T => {
  if (!isObj(node as unknown)) return node;
  if (Array.isArray(node)) return node.map((x) => stripMeta(x)) as unknown as T;
  const out: Rec = {};
  for (const [k, v] of Object.entries(node as Rec)) {
    if (k.startsWith('_')) continue;
    out[k] = stripMeta(v);
  }
  return out as T;
};

/** Internal: shared condition cleanup pipeline (trim redundant/transient empty groups, strip
 *  editor metadata, and stamp `coerceType` from the narrowed lens). */
export const cleanCondition = (
  condition: Condition,
  lens: Lens | LensNarrowing,
  emptyFallback: Condition = EMPTY_CONDITION,
): Condition => coerceRule(stripMeta(trimEmptyGroups(condition) ?? emptyFallback), lens);

const defaultMakeId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export const withIds = (node: Condition, makeId: () => string = defaultMakeId): Condition => {
  if (!isObj(node)) return node;
  const rec = node as Rec;
  const operator = groupOperator(node);
  if (operator) {
    const next: Rec = {
      ...rec,
      [operator]: (rec[operator] as Condition[]).map((c) => withIds(c, makeId)),
    };
    if (next.__groupId === undefined) next.__groupId = makeId();
    return next as Condition;
  }
  const withChildren = mapSubConditions(node, (sub) => withIds(sub, makeId)) as Rec;
  const next: Rec = withChildren === rec ? { ...rec } : withChildren;
  if (next.__id === undefined) next.__id = makeId();
  return next as Condition;
};
