import type { Condition } from '@inixiative/json-rules';
import type { ViewAt } from '../surface';
import { isLeadingPrefix } from './canonical';
import { selectorClauseAt, selectorsApply } from './selectorClause';
import type { Facet } from './types';

/** A `where` may be a single condition or an `all` group — normalize to the flat
 *  list of leading conditions it contributes. */
export const whereConditions = (where: Condition | undefined): Condition[] => {
  if (!where) return [];
  const all = (where as { all?: Condition[] }).all;
  return Array.isArray(all) ? all : [where];
};

/** How many of a matched `node`'s leading conditions are the facet's fixed `where`
 *  (0 when it isn't at this node — e.g. an upstream traversal node whose `where`
 *  lives deeper). A renderer hides exactly this many. Reads an array node's
 *  `condition.all` or a group's own `all`/`any`. */
export const leadingWhereCount = (facet: Facet, node: Condition): number => {
  const lead = whereConditions(facet.where);
  if (lead.length === 0) return 0;
  const rec = node as { condition?: Condition; all?: Condition[] };
  // Identity counts only inside an `all` compound — in an `any`, the clause is a
  // disjunct, not identity.
  const conds = rec.condition
    ? ((rec.condition as { all?: Condition[] }).all ?? [])
    : (rec.all ?? []);
  return isLeadingPrefix(lead, conds) ? lead.length : 0;
};

/** {@link leadingWhereCount} generalized to the full identity block: the fixed
 *  `where` prefix plus — immediately after it — the first clause per declared
 *  selector field. A selector clause is identity the `where` machinery can't see
 *  (it's user-picked data, not decoration), yet absorbing it into an `any` breaks
 *  the facet's meaning exactly the same way — "answered the question at all OR
 *  gave one of these answers". Duplicate clauses on a selector field stay
 *  ordinary rows (only the first is the selector's own knob). Where selectors
 *  don't apply ({@link selectorsApply} — multi-hop collections, presets), this
 *  is exactly {@link leadingWhereCount}. */
export const leadingIdentityCount = (scope: ViewAt, facet: Facet, node: Condition): number => {
  if (!selectorsApply(scope, facet)) return leadingWhereCount(facet, node);
  const whereLead = whereConditions(facet.where);
  const rec = node as { condition?: Condition; all?: Condition[] };
  // Identity counts only inside an `all` compound — in an `any`, the clauses are
  // disjuncts, not identity.
  const conds = rec.condition
    ? ((rec.condition as { all?: Condition[] }).all ?? [])
    : (rec.all ?? []);
  if (whereLead.length > 0 && !isLeadingPrefix(whereLead, conds)) return 0;
  let count = whereLead.length;
  const seen = new Set<string>();
  while (count < conds.length) {
    const field = selectorClauseAt(facet, conds, count);
    if (field === undefined || seen.has(field)) break;
    seen.add(field);
    count += 1;
  }
  return count;
};
