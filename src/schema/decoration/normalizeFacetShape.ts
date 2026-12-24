import type { Condition } from '@inixiative/json-rules';
import { sortBy } from 'es-toolkit';
import { groupChildren } from '../../core/tree';
import { blockOf, conjoinedClauses, facetParts } from './identity';
import type { Facet } from './types';

/** The user's rows as the one group that ends a facet's block, which is their own where that is
 *  what they are. */
export const rowsGroupOf = (rows: Condition[]): Condition =>
  rows.length === 1 && groupChildren(rows[0]) ? rows[0] : { all: rows };

/** A matched node in the shape the builder edits: `{ all: [...where, ...picked selectors, rows] }`,
 *  the user's rows in a group of their own, so that no toggle of theirs reaches the clauses that
 *  make the rule this facet. It means the same: an `all` has no order. */
export const normalizeFacetShape = (facet: Facet, node: Condition): Condition => {
  const block = blockOf(node);
  // A rule saved without rows ends in a pick. A group there is the rows, whatever they are on.
  const isRow = (end: Condition) => groupChildren(end) !== undefined;
  const { where, picks, rows } = facetParts(facet, conjoinedClauses(block), isRow);
  const order = facet.selectors?.map(({ field }) => field) ?? [];
  const picked = sortBy(picks, [({ field }) => order.indexOf(field)]);
  const identity = [...where, ...picked.map(({ clause }) => clause)];
  if (!identity.length) return node;

  const shaped = { ...(block as object), all: [...identity, rowsGroupOf(rows)] };
  return (block === node ? shaped : { ...(node as object), condition: shaped }) as Condition;
};
