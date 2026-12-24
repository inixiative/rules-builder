import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import { isLeadingPrefix } from './canonical';
import { whereConditions } from './identity';
import { selectorClauseAt } from './selectorClause';
import type { Facet } from './types';

/**
 * Write a selector clause into a facet's group-shaped block, preserving the
 * canonical shape and the rows group's own operator. `value: null` removes the
 * clause; an array value writes an `in` clause (the multi-pick form of the
 * selector). This is the ONE write seam for selector dropdowns: an existing
 * clause is replaced at its position; a new clause lands in the identity block
 * ABOVE the rows group — never inside it — so a prior ALL/ANY toggle keeps
 * meaning what it said: `{ any: rows }` becomes `{ all: [clause, { any: rows }] }`,
 * not `{ any: [clause, ...rows] }`. Three things are never touched:
 *  - a disjunct: a same-field clause counts as the selector's own ONLY when
 *    conjoined — inside an `any` it means something else, so a write conjoins
 *    outside and the disjunct stays an honestly visible row;
 *  - the fixed `where`: the search starts after the where prefix, so identity
 *    the decoration owns can never be replaced or deleted through the dropdown,
 *    even when the where sits on a declared selector field;
 *  - the trailing rows group: a compound in the final position is the rows
 *    surface, never a claimable clause, even when its children are uniform on
 *    the selector field.
 * Writes go at the block the caller hands over — a branch group's own top, or a
 * single-hop collection node's `condition`. Multi-hop collections never reach
 * here ({@link selectorsApply}): their block lives down a traversal chain and
 * the builder offers no selector seam there.
 */
export const writeSelectorClause = (
  facet: Facet,
  condition: Condition | undefined,
  field: string,
  value: unknown,
): Condition => {
  const cond = condition ?? ({ all: [] } as Condition);
  const rec = cond as Record<string, unknown>;
  const key = groupOperator(cond);
  const children: Condition[] = key ? [...(rec[key] as Condition[])] : [];
  // The where prefix is off-limits: the selector's clause can only live after it.
  const whereLead = whereConditions(facet.where);
  const whereBlock =
    key === 'all' && whereLead.length > 0 && isLeadingPrefix(whereLead, children)
      ? whereLead.length
      : 0;
  const found =
    key === 'all'
      ? children.findIndex(
          (_c, i) => i >= whereBlock && selectorClauseAt(facet, children, i) === field,
        )
      : -1;

  if (value === null) {
    if (found < 0 || !key) return cond;
    children.splice(found, 1);
    // A whereless facet whose identity was just cleared may leave a lone rows
    // group behind — `{ all: [{ any: rows }] }` unwraps to `{ any: rows }`, so
    // the toggle surface is the group itself again.
    const only = children[0];
    if (
      key === 'all' &&
      children.length === 1 &&
      only &&
      groupChildren(only) !== undefined &&
      whereLead.length === 0 &&
      children.findIndex((_c, i) => selectorClauseAt(facet, children, i) !== undefined) < 0
    )
      return only;
    return { ...rec, [key]: children } as Condition;
  }

  // The dropdown's own semantics: one pick pins with `equals`, several with `in`.
  // Always a fresh leaf — the prior clause may be an `in` or a compound OR block,
  // and coercion stamping happens at emit.
  const clause = { field, operator: Array.isArray(value) ? 'in' : 'equals', value } as Condition;

  if (found >= 0) {
    // Replace at position — the canonical shape is preserved.
    children[found] = clause;
    return { ...rec, [key as string]: children } as Condition;
  }

  // An `any` group (or a non-group) is all rows — the clause must conjoin OUTSIDE
  // it. This is the second corruption entry point: appending INTO the group would
  // faithfully preserve an already-toggled `any` around the identity.
  if (key !== 'all') return { all: [clause, cond] } as Condition;

  // An `all` group: insert at the end of the present identity block (the fixed
  // `where` prefix, then existing selector clauses), and wrap whatever follows as
  // the one trailing rows group the canonical shape requires.
  let block = whereBlock;
  const seen = new Set<string>();
  while (block < children.length) {
    const nextField = selectorClauseAt(facet, children, block);
    if (nextField === undefined || seen.has(nextField)) break;
    seen.add(nextField);
    block += 1;
  }
  const identity = children.slice(0, block);
  const rest = children.slice(block);
  const tail =
    rest.length === 1 && rest[0] && groupChildren(rest[0]) !== undefined
      ? rest[0]
      : ({ all: rest } as Condition);
  return { ...rec, all: [...identity, clause, tail] } as Condition;
};
