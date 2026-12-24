import type { Condition } from '@inixiative/json-rules';
import { last, takeWhile } from 'es-toolkit';
import { groupChildren, groupOperator } from '../../core/tree';
import type { ViewAt } from '../surface';
import { canonicalKey, claimClauses } from './canonical';
import { selectorClauseField, selectorsApply } from './selectorClause';
import type { Facet } from './types';

/** The clauses a fixed `where` holds a rule to: those of an `all`, else the one condition. */
export const whereConditions = (where: Condition | undefined): Condition[] => {
  if (!where) return [];
  return groupOperator(where) === 'all' ? (groupChildren(where) ?? []) : [where];
};

/** The group a facet's clauses stand in: an array rule's `condition`, or a branch's own node. */
export const blockOf = (node: Condition): Condition =>
  (node as { condition?: Condition }).condition ?? node;

/** The clauses of an `all`. Of an `any` there are none: each of its clauses is an alternative, not
 *  what the rule is about, so none makes the rule a facet. */
export const conjoinedClauses = (block: Condition | undefined): Condition[] =>
  (block !== undefined && groupOperator(block) === 'all' && groupChildren(block)) || [];

/** A block's clauses, sorted into what makes the rule the facet and what the user adds to it. */
type FacetParts = {
  where: Condition[];
  /** The first clause on each selector's field; a second is a row, or nothing would show it. */
  picks: { field: string; clause: Condition }[];
  rows: Condition[];
};

/** The clause left at the end is a row where `isRow` says so, even on a selector's field: here where
 *  it ends the block too, since a block in shape ends with its rows. */
export const facetParts = (
  facet: Facet,
  clauses: Condition[],
  isRow = (end: Condition): boolean => end === last(clauses),
): FacetParts => {
  const found = claimClauses(whereConditions(facet.where), clauses);
  const { claimed: where, rest } = found ?? { claimed: [], rest: clauses };
  const parts: FacetParts = { where, picks: [], rows: [] };
  for (const [i, clause] of rest.entries()) {
    const isEndRow = i === rest.length - 1 && isRow(clause);
    const field = isEndRow ? undefined : selectorClauseField(facet, clause);
    const isPicked = parts.picks.some((pick) => pick.field === field);
    if (field === undefined || isPicked) parts.rows.push(clause);
    else parts.picks.push({ field, clause });
  }
  return parts;
};

/** How many of a matched `node`'s leading clauses are the facet's fixed `where`. A renderer hides
 *  exactly this many. */
export const leadingWhereCount = (facet: Facet, node: Condition): number => {
  const where = whereConditions(facet.where);
  const leading = conjoinedClauses(blockOf(node)).slice(0, where.length);
  return canonicalKey(leading) === canonicalKey(where) ? where.length : 0;
};

/** {@link leadingWhereCount} and the picked selectors after it: every clause that makes the node
 *  the facet, and so stands outside the rows a user groups and toggles. */
export const leadingIdentityCount = (scope: ViewAt, facet: Facet, node: Condition): number => {
  const whereCount = leadingWhereCount(facet, node);
  const isWhole = whereCount === whereConditions(facet.where).length;
  if (!isWhole || !selectorsApply(scope, facet)) return whereCount;
  const clauses = conjoinedClauses(blockOf(node));
  const { picks } = facetParts(facet, clauses);
  const leading = takeWhile(picks, ({ clause }, i) => clause === clauses[whereCount + i]);
  return whereCount + leading.length;
};
