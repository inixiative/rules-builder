import type { Condition } from '@inixiative/json-rules';
import { groupMeta } from '../../core/decorate';
import { groupOperator } from '../../core/tree';
import { conjoinedClauses, facetParts } from './identity';
import { rowsGroupOf } from './normalizeFacetShape';
import type { Facet } from './types';

/**
 * A facet's block with `value` picked for the selector on `field`: one value or a list of them, or
 * `null` for no pick. A new pick goes above the rows, never among them, so an `any` the user toggled
 * the rows to still means what it said: `{ any: rows }` becomes `{ all: [pick, { any: rows }] }`.
 *
 * The block is a branch's own group or a collection rule's `condition`. A facet its selectors do not
 * apply to ({@link selectorsApply}) has none to write in.
 */
export const writeSelectorClause = (
  facet: Facet,
  condition: Condition | undefined,
  field: string,
  value: unknown,
): Condition => {
  const block = condition ?? { all: [] };
  const { where, picks, rows } = facetParts(facet, conjoinedClauses(block), { endsInRow: true });
  const isPicked = picks.some((pick) => pick.field === field);
  const blockWith = (identity: Condition[]) =>
    ({ ...(block as object), all: [...identity, rowsGroupOf(rows)] }) as Condition;

  if (value === null) {
    if (!isPicked) return block;
    const kept = picks.filter((pick) => pick.field !== field).map(({ clause }) => clause);
    if (where.length || kept.length) return blockWith([...where, ...kept]);
    // With no clause left to stand beside, the rows are the block again, and their toggle its own.
    return { ...groupMeta(block), ...(rowsGroupOf(rows) as object) } as Condition;
  }

  const clause = { field, operator: Array.isArray(value) ? 'in' : 'equals', value } as Condition;
  if (groupOperator(block) !== 'all') return { all: [clause, rowsGroupOf([block])] };
  const clauses = picks.map((pick) => (pick.field === field ? clause : pick.clause));
  return blockWith([...where, ...clauses, ...(isPicked ? [] : [clause])]);
};
