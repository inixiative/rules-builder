import type { Condition } from '@inixiative/json-rules';
import { sortBy } from 'es-toolkit';
import { groupChildren } from '../../core/tree';
import type { FacetParts } from './facetParts';
import type { Facet } from './types';

/** The user's rows as the one group that ends a facet's block, which is their own where that is
 *  what they are. */
export const rowsGroupOf = (rows: Condition[]): Condition =>
  rows.length === 1 && groupChildren(rows[0]) ? rows[0] : { all: rows };

/** A facet's block in the shape the builder edits: `{ all: [...where, ...selector clauses, rows] }`,
 *  the selectors in the order of their dropdowns, and the rows in a group of their own, so that no
 *  toggle of theirs reaches the clauses that make the rule this facet. */
export const shapeBlock = (
  { selectors = [] }: Facet,
  block: Condition,
  { where, selectorClauses, rows }: FacetParts,
): Condition => {
  const order = selectors.map(({ field }) => field);
  const ordered = sortBy(selectorClauses, [({ field }) => order.indexOf(field)]);
  const all = [...where, ...ordered.map(({ clause }) => clause), rowsGroupOf(rows)];
  return { ...(block as object), all } as Condition;
};
