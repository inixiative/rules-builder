import type { Condition } from '@inixiative/json-rules';
import { asGroupRoot, groupChildren, groupOperator } from '../../core/tree';

/** The clauses a fixed `where` holds a rule to: those of an `all`, else the one condition. */
export const whereConditions = (where: Condition | undefined): Condition[] => {
  if (!where) return [];
  return groupOperator(where) === 'all' ? (groupChildren(where) ?? []) : [where];
};

/** The group a facet's clauses stand in: an array rule's `condition`, or a branch's own node. */
export const blockOf = (node: Condition): Condition => {
  const { condition } = node as { condition?: Condition | null };
  return condition == null ? node : asGroupRoot(condition);
};

/** The clauses of an `all`. Of an `any` there are none: each of its clauses is an alternative, so
 *  none is a fixed clause or a pick. */
export const conjoinedClauses = (block: Condition | undefined): Condition[] =>
  (block !== undefined && groupOperator(block) === 'all' && groupChildren(block)) || [];
