import type { Condition } from '@inixiative/json-rules';
import { getNode, groupChildren, groupOperator, type RulePath } from '../../core/tree';
import { partitionOptions } from '../../schema/partition';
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
  name: string,
  siblings: Condition[],
): BuilderField | undefined => {
  if (!field?.groupBy || !field.options) return field;
  const options = partitionOptions(field.options, name, field.groupBy, siblings);
  if (options === field.options) return field;
  return { ...field, options, enumValues: options.map((o) => o.value) };
};
