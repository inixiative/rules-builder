import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import { blockOf, facetParts } from './identity';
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
  // Inside an `any` a clause is an alternative, not what the rule is about.
  if (groupOperator(block) !== 'all') return node;
  const clauses = groupChildren(block) ?? [];
  // A rule saved without rows ends in a pick. A group there is the rows, whatever they are on.
  const endsInRow = clauses.length > 0 && groupChildren(clauses[clauses.length - 1]) !== undefined;
  const { where, picks, rows } = facetParts(facet, clauses, { endsInRow });
  const identity = [...where, ...picks.map(({ clause }) => clause)];
  if (!identity.length) return node;

  const shaped = { ...(block as object), all: [...identity, rowsGroupOf(rows)] };
  return (block === node ? shaped : { ...(node as object), condition: shaped }) as Condition;
};
