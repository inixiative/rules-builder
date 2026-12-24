import type { Condition } from '@inixiative/json-rules';
import { groupMeta } from '../../core/decorate';
import { asGroupRoot, groupChildren, groupOperator } from '../../core/tree';
import { conjoinedClauses } from './clauses';
import { facetParts } from './facetParts';
import { rowsGroupOf, shapeBlock } from './shapeBlock';
import type { Facet } from './types';

/** A row a facet starts with on a dropdown's column: nothing is picked there yet. */
const isBlank = (clause: Condition): boolean => (clause as { value?: unknown }).value === '';

/** `block` without the clause picked for the selector on `field`. Another clause on that field is a
 *  row, and stays. */
const withoutPick = (facet: Facet, block: Condition, field: string): Condition => {
  const { where, selectorClauses, rows } = facetParts(facet, conjoinedClauses(block));
  const kept = selectorClauses.filter((picked) => picked.field !== field);
  if (kept.length === selectorClauses.length) return block;
  const rowsGroup = rowsGroupOf(rows);
  // Beside nothing, the rows are the block again, and their toggle its own: unless one is on a
  // selector's field, where out of its group it would read as the pick.
  const { selectorClauses: misread } = facetParts(facet, conjoinedClauses(rowsGroup));
  if (where.length || kept.length || misread.length)
    return shapeBlock(facet, block, { where, selectorClauses: kept, rows });
  return { ...groupMeta(block), ...(rowsGroup as object) } as Condition;
};

/**
 * A facet's block with `value` picked for the selector on `field`: one value or a list of them, or
 * `null` for no pick. A new pick goes above the rows, never among them, so an `any` the user toggled
 * the rows to still means what it said: `{ any: rows }` becomes `{ all: [pick, { any: rows }] }`.
 *
 * The block is a branch's own group or an array rule's `condition`. A facet its selectors do not
 * apply to ({@link selectorsApply}) has none to write in.
 */
export const writeSelectorClause = (
  facet: Facet,
  condition: Condition | undefined,
  field: string,
  value: unknown,
): Condition => {
  const block = asGroupRoot(condition);
  if (value === null) return withoutPick(facet, block, field);

  const clause = { field, operator: Array.isArray(value) ? 'in' : 'equals', value } as Condition;
  if (groupOperator(block) === 'any')
    return { ...groupMeta(block), all: [clause, { any: groupChildren(block) }] } as Condition;
  const parts = facetParts(facet, conjoinedClauses(block));
  const others = parts.selectorClauses.filter(
    (picked) => picked.field !== field && !isBlank(picked.clause),
  );
  return shapeBlock(facet, block, { ...parts, selectorClauses: [...others, { field, clause }] });
};
