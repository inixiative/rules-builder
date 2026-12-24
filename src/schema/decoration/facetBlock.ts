import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import type { ViewAt } from '../surface';
import { blockOf, facetParts, leadingIdentityCount, leadingWhereCount } from './identity';
import type { Facet } from './types';

/** A facet's rule in its canonical shape: the clauses that make it the facet (its fixed `where`,
 *  then the picked selectors), followed by one group holding the user's rows. */
export type FacetBlock = {
  selectorClauses: { field: string; clause: Condition; index: number }[];
  rows: Condition;
  rowsIndex: number;
};

/** `undefined` for any other shape. That one is built whole, so nothing in it is hidden, and a
 *  toggle that breaks the facet shows that it does. */
export const facetBlockOf = (
  scope: ViewAt,
  facet: Facet,
  node: Condition,
): FacetBlock | undefined => {
  const clauses = groupChildren(blockOf(node)) ?? [];
  const rowsIndex = leadingIdentityCount(scope, facet, node);
  const rows = clauses[rowsIndex];
  if (rowsIndex === 0 || clauses.length !== rowsIndex + 1 || !groupOperator(rows)) return undefined;
  const whereCount = leadingWhereCount(facet, node);
  const { picks } = facetParts(facet, clauses);
  const selectorClauses = picks.map((pick, i) => ({ ...pick, index: whereCount + i }));
  return { rows, rowsIndex, selectorClauses };
};
