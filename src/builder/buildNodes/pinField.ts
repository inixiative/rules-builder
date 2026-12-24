import type { Condition } from '@inixiative/json-rules';
import { getNode, groupChildren, groupOperator, type RulePath } from '../../core/tree';
import { optionsInPartition } from '../../schema/partition';
import type { BuilderField } from '../../schema/surface';

/** The clauses conjoined with the node at a path, through the groups above it. An `any` holds its
 *  own children apart, but what is conjoined above it holds on every branch. */
export const conjoinedClauses = (root: Condition, path: RulePath): Condition[] => {
  const out: Condition[] = [];
  for (let d = path.length - 1; d >= 0; d--) {
    const parent = getNode(root, path.slice(0, d)) as Condition;
    const children = groupChildren(parent);
    if (!children) break;
    if (groupOperator(parent) === 'all') out.push(...children.filter((_, i) => i !== path[d]));
  }
  return out;
};

/** A grouped field offering, and admitting, only the partition the clauses conjoined with it
 *  select. The pin is read from the rule itself, so the picker never promises less than the rule
 *  enforces. */
export const pinField = (
  field: BuilderField,
  name: string,
  conjoined: Condition[],
): BuilderField => {
  if (!field.groupBy || !field.options) return field;
  const options = optionsInPartition(field.options, name, field.groupBy, conjoined);
  return { ...field, options, enumValues: options.map((o) => o.value) };
};
