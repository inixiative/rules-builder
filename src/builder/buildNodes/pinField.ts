import type { Condition } from '@inixiative/json-rules';
import { getNode, groupChildren, groupOperator, type RulePath } from '../../core/tree';
import type { BuilderField } from '../../schema/surface';

/**
 * Author-time partition pin. A grouped field (surface `groupBy` axes) narrows its
 * options — AND its `enumValues`, so validity gates on the partition — to the
 * slice selected by conjoined sibling clauses on its axes. Only an `all` block
 * pins (an `any` sibling is not conjunctive); `equals` pins one key, `in` a
 * union, several clauses on one axis intersect; bind/path/unset never pin. The
 * pin derives FROM the semantic clauses, so the picker cannot promise a narrower
 * vocabulary than the rule enforces.
 */
export const axisSiblings = (root: Condition, path: RulePath): Condition[] => {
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

export const pinField = (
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
