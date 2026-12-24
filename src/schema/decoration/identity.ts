import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import type { ViewAt } from '../surface';
import { isLeadingPrefix } from './canonical';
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

const whereCountIn = (facet: Facet, clauses: Condition[]): number => {
  const where = whereConditions(facet.where);
  return isLeadingPrefix(where, clauses) ? where.length : 0;
};

/** The selector field each clause is the pick of. The fixed `where` is not the user's, even on a
 *  selector's field, and the last clause is always a row: a block in shape ends with the rows. */
export const pickedFields = (facet: Facet, clauses: Condition[]): (string | undefined)[] => {
  const whereCount = whereCountIn(facet, clauses);
  return clauses.map((clause, i) =>
    i < whereCount || i === clauses.length - 1 ? undefined : selectorClauseField(facet, clause),
  );
};

/** How many clauses lead the rows: the fixed `where`, then the first pick of each selector field. A
 *  second pick on a field is a row, or it would be hidden with nothing to show it. */
export const identityCountIn = (facet: Facet, clauses: Condition[]): number => {
  const whereCount = whereCountIn(facet, clauses);
  const picked = pickedFields(facet, clauses);
  const firstRow = picked.findIndex(
    (field, i) => i >= whereCount && (field === undefined || picked.indexOf(field) < i),
  );
  return firstRow < 0 ? clauses.length : firstRow;
};

/** How many of a matched `node`'s leading clauses are the facet's fixed `where`. A renderer hides
 *  exactly this many. */
export const leadingWhereCount = (facet: Facet, node: Condition): number =>
  whereCountIn(facet, conjoinedClauses(blockOf(node)));

/** {@link leadingWhereCount} and the picked selectors after it: every clause that makes the node
 *  the facet, and so stands outside the rows a user groups and toggles. */
export const leadingIdentityCount = (scope: ViewAt, facet: Facet, node: Condition): number => {
  const clauses = conjoinedClauses(blockOf(node));
  const whereCount = whereCountIn(facet, clauses);
  const isWhole = whereCount === whereConditions(facet.where).length;
  return isWhole && selectorsApply(scope, facet) ? identityCountIn(facet, clauses) : whereCount;
};
