import type { Condition } from '@inixiative/json-rules';
import { blockOf, conjoinedClauses } from './clauses';
import { facetParts } from './facetParts';
import { shapeBlock } from './shapeBlock';
import type { Facet } from './types';

/** A matched node with its block in the builder's shape ({@link shapeBlock}). It means the same: an
 *  `all` has no order. */
export const normalizeFacetShape = (facet: Facet, node: Condition): Condition => {
  const block = blockOf(node);
  const parts = facetParts(facet, conjoinedClauses(block));
  if (!parts.where.length && !parts.selectorClauses.length) return node;
  const shaped = shapeBlock(facet, block, parts);
  return (block === node ? shaped : { ...(node as object), condition: shaped }) as Condition;
};
