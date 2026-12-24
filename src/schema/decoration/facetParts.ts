import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import { claimClauses } from './canonical';
import { whereConditions } from './clauses';
import { selectorClauseField } from './selectorClause';
import type { Facet } from './types';

/** A block's clauses, sorted into what makes the rule the facet and what the user adds to it. */
export type FacetParts = {
  where: Condition[];
  /** The first on each selector's field; a second is a row, or nothing would show it. */
  selectorClauses: { field: string; clause: Condition }[];
  rows: Condition[];
};

/** The clause left last once the `where` is taken is the rows if it is a group, even where all of them
 *  are on a selector's field. */
export const facetParts = (facet: Facet, clauses: Condition[]): FacetParts => {
  const found = claimClauses(whereConditions(facet.where), clauses);
  const { claimed: where, rest } = found ?? { claimed: [], rest: clauses };
  const parts: FacetParts = { where, selectorClauses: [], rows: [] };
  for (const [i, clause] of rest.entries()) {
    const isRowsGroup = i === rest.length - 1 && groupChildren(clause) !== undefined;
    const field = isRowsGroup ? undefined : selectorClauseField(facet, clause);
    const isPicked = parts.selectorClauses.some((picked) => picked.field === field);
    if (field === undefined || isPicked) parts.rows.push(clause);
    else parts.selectorClauses.push({ field, clause });
  }
  return parts;
};
