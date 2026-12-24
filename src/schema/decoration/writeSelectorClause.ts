import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import { conjoinedClauses, identityCountIn, pickedFields, whereConditions } from './identity';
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
  const clauses = conjoinedClauses(block);
  const pickedAt = pickedFields(facet, clauses).indexOf(field);
  const withClauses = (all: Condition[]) => ({ ...(block as object), all }) as Condition;

  if (value === null) {
    if (pickedAt < 0) return block;
    const rest = clauses.filter((_, i) => i !== pickedAt);
    // With no clause left to stand beside, the rows are the block again, and their toggle its own.
    const isRowsAlone =
      rest.length === 1 && groupChildren(rest[0]) && !whereConditions(facet.where).length;
    return isRowsAlone ? rest[0] : withClauses(rest);
  }

  const pick = { field, operator: Array.isArray(value) ? 'in' : 'equals', value } as Condition;
  if (pickedAt >= 0)
    return withClauses(clauses.map((clause, i) => (i === pickedAt ? pick : clause)));
  if (groupOperator(block) !== 'all') return { all: [pick, block] };
  const count = identityCountIn(facet, clauses);
  return withClauses([...clauses.slice(0, count), pick, rowsGroupOf(clauses.slice(count))]);
};
