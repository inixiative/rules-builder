import type { Condition } from '@inixiative/json-rules';
import { isPlainObject } from 'es-toolkit';
import { groupChildren, groupOperator } from './tree';

type Rec = Record<string, unknown>;
const isObj = (c: unknown): c is Rec => typeof c === 'object' && c !== null;

const TRIM_SUB_CONDITION_KEYS = ['condition', 'filter', 'if', 'then', 'else'] as const;
const ID_SUB_CONDITION_KEYS = ['condition', 'filter'] as const;

const isEmptyGroupOf = (node: Condition, operator: 'all' | 'any'): boolean =>
  groupOperator(node) === operator && (groupChildren(node)?.length ?? 0) === 0;

const isOptionalSubCondition = (rec: Rec, key: (typeof TRIM_SUB_CONDITION_KEYS)[number]): boolean =>
  key === 'filter' || key === 'else' || (key === 'condition' && 'aggregate' in rec);

export const isRedundantOptionalSubCondition = (
  parent: Rec,
  key: (typeof TRIM_SUB_CONDITION_KEYS)[number],
  value: Condition,
): boolean => isOptionalSubCondition(parent, key) && isEmptyGroupOf(value, 'all');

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

const trimEmptyGroupsInNode = (node: Condition): Condition => {
  if (!isObj(node)) return node;
  const rec = node as Rec;
  const operator = groupOperator(node);
  if (!operator) {
    let next: Rec | undefined;
    for (const sub of TRIM_SUB_CONDITION_KEYS) {
      if (!isObj(rec[sub])) continue;
      const trimmed = trimEmptyGroupsInNode(rec[sub] as Condition);
      if (isRedundantOptionalSubCondition(rec, sub, trimmed)) {
        next = next ?? { ...rec };
        delete next[sub];
        continue;
      }
      if (trimmed === rec[sub]) continue;
      next = next ?? { ...rec };
      next[sub] = trimmed;
    }
    return (next ?? node) as Condition;
  }
  const rawChildren = rec[operator] as Condition[];
  const kept: Condition[] = [];
  let changed = false;
  for (const child of rawChildren) {
    const trimmed = trimEmptyGroupsInNode(child);
    if (isEmptyGroupOf(trimmed, operator)) {
      changed = true;
      continue;
    }
    if (trimmed !== child) changed = true;
    kept.push(trimmed);
  }
  return changed ? ({ [operator]: kept, ...groupMeta(node) } as Condition) : node;
};

export const trimEmptyGroups = (node: Condition): Condition | undefined => {
  const trimmed = trimEmptyGroupsInNode(node);
  return isEmptyGroupOf(trimmed, 'all') ? undefined : trimmed;
};

// Removes editor metadata deeply. Convention: internal/meta keys are `__`-prefixed
// (`_` alone marks an unused binding, not a value); stripping on the `_` prefix
// covers both and keeps this artifact-agnostic — usable on any tree (conditions,
// maps, lenses, …).
export const stripMeta = <T>(node: T): T => {
  if (Array.isArray(node)) return node.map((x) => stripMeta(x)) as unknown as T;
  if (!isPlainObject(node)) return node;
  const out: Rec = {};
  for (const [k, v] of Object.entries(node as Rec)) {
    if (k.startsWith('_')) continue;
    out[k] = stripMeta(v);
  }
  return out as T;
};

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
  const next: Rec = { ...rec };
  for (const sub of ID_SUB_CONDITION_KEYS) {
    if (isObj(next[sub])) next[sub] = withIds(next[sub] as Condition, makeId);
  }
  if (next.__id === undefined) next.__id = makeId();
  return next as Condition;
};
