import type { Condition } from '@inixiative/json-rules';
import { takeWhile } from 'es-toolkit';
import type { ViewAt } from '../surface';
import { canonicalKey } from './canonical';
import { blockOf, conjoinedClauses, whereConditions } from './clauses';
import { facetParts } from './facetParts';
import { isPreset } from './preset';
import { selectorsApply } from './selectorClause';
import type { Facet } from './types';

/** How many of a matched `node`'s leading clauses are the facet's fixed `where`: none for a preset,
 *  whose `where` is not read. A renderer hides exactly this many. */
export const leadingWhereCount = (facet: Facet, node: Condition): number => {
  if (isPreset(facet)) return 0;
  const where = whereConditions(facet.where);
  const leading = conjoinedClauses(blockOf(node)).slice(0, where.length);
  return canonicalKey({ all: leading }) === canonicalKey({ all: where }) ? where.length : 0;
};

/** {@link leadingWhereCount} and the picked selectors after it: every clause that makes the node
 *  the facet, and so stands outside the rows a user groups and toggles. */
export const leadingIdentityCount = (scope: ViewAt, facet: Facet, node: Condition): number => {
  const whereCount = leadingWhereCount(facet, node);
  const isWhole = whereCount === whereConditions(facet.where).length;
  if (!isWhole || !selectorsApply(scope, facet)) return whereCount;
  const clauses = conjoinedClauses(blockOf(node));
  const { selectorClauses } = facetParts(facet, clauses);
  const leading = takeWhile(selectorClauses, ({ clause }, i) => clause === clauses[whereCount + i]);
  return whereCount + leading.length;
};
