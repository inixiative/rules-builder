import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { blockOf } from './clauses';
import { facetParts } from './facetParts';
import { leadingIdentityCount } from './leadingClauses';
import type { Facet } from './types';

/** What a facet's block holds, by where it stands there ({@link shapeBlock}). */
export type FacetBlock = {
  selectorClauses: { field: string; clause: Condition; index: number }[];
  rowsGroup: Condition;
  rowsIndex: number;
};

/** `undefined` for a block in any other shape. That one is built whole, so nothing in it is hidden,
 *  and a toggle that breaks the facet shows that it does. */
export const facetBlockOf = (
  scope: ViewAt,
  facet: Facet,
  node: Condition,
): FacetBlock | undefined => {
  const clauses = groupChildren(blockOf(node)) ?? [];
  const rowsIndex = leadingIdentityCount(scope, facet, node);
  const rowsGroup = clauses[rowsIndex];
  if (rowsIndex === 0 || clauses.length !== rowsIndex + 1 || !groupChildren(rowsGroup))
    return undefined;
  const { where, selectorClauses } = facetParts(facet, clauses);
  const placed = selectorClauses.map((picked, i) => ({ ...picked, index: where.length + i }));
  return { rowsGroup, rowsIndex, selectorClauses: placed };
};
