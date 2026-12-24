import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import type { ViewAt } from '../surface';
import { claimClauses } from './canonical';
import { whereConditions } from './identity';
import { selectorClauseField, selectorsApply } from './selectorClause';
import type { Facet } from './types';

/** The user's rows as the one group that ends a facet's block, which is their own where that is
 *  what they are. */
export const rowsGroupOf = (rows: Condition[]): Condition =>
  rows.length === 1 && groupChildren(rows[0]) ? rows[0] : { all: rows };

/** A matched node in the shape the builder edits: `{ all: [...where, ...picked selectors, rows] }`,
 *  the user's rows in a group of their own, so that no toggle of theirs reaches the clauses that
 *  make the rule this facet. It means the same: an `all` has no order. */
export const normalizeFacetShape = (scope: ViewAt, facet: Facet, node: Condition): Condition => {
  const condition = (node as { condition?: Condition }).condition;
  const block = condition ?? node;
  // Inside an `any` a clause is an alternative, not what the rule is about.
  if (groupOperator(block) !== 'all') return node;
  const found = claimClauses(whereConditions(facet.where), groupChildren(block) ?? []);
  if (!found) return node;
  const { claimed, rest } = found;

  // Only the first clause on a selector's field is its pick; another is a row. The last group is
  // the rows, even where all of them are on that field.
  for (const { field } of selectorsApply(scope, facet) ? (facet.selectors ?? []) : []) {
    const at = rest.findIndex(
      (clause, i) =>
        selectorClauseField(facet, clause) === field &&
        !(i === rest.length - 1 && groupChildren(clause)),
    );
    if (at >= 0) claimed.push(...rest.splice(at, 1));
  }
  if (!claimed.length) return node;

  const shaped = { ...(block as object), all: [...claimed, rowsGroupOf(rest)] };
  return (
    condition === undefined ? shaped : { ...(node as object), condition: shaped }
  ) as Condition;
};
