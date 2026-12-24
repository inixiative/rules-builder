import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { sameConditions } from './canonical';
import { whereConditions } from './identity';
import { selectorClauseField, selectorsApply } from './selectorClause';
import type { Facet } from './types';

/**
 * Ingest normalization into the canonical facet shape: identity clauses leading,
 * the user's rows in ONE trailing group — `{ all: [...where, ...selector clauses,
 * { all|any: rows }] }`. The rows group is the facet's editable surface (its
 * toggle and paths are real); the identity is a sibling, structurally outside
 * every user control, so no toggle can absorb it — the invariant the deleted
 * lockedGroupView used to fake with a view-time rewrite. A selector-backed facet's
 * picked clause (the survey question, the badge name) is identity the same way
 * its `where` would be: user data rather than decoration, but absorbing it into
 * an `any` corrupts the meaning identically. Legacy flat rules, hand/AI-authored
 * clause order, and the pre-0.23 nested-any toggle shape all land here; semantics
 * never change (`all` is order-independent and the wrap is a conjunction of one
 * group).
 */
export const normalizeFacetShape = (scope: ViewAt, facet: Facet, node: Condition): Condition => {
  const lead = whereConditions(facet.where);
  const selectorFields = selectorsApply(scope, facet)
    ? (facet.selectors ?? []).map((s) => s.field)
    : [];
  if (lead.length === 0 && selectorFields.length === 0) return node;

  // Claim each identity clause (any position), wrap what remains as the rows
  // group. `undefined` = already canonical or not claimable — leave untouched.
  const canonicalize = (conds: Condition[]): Condition[] | undefined => {
    const rest = [...conds];
    const identity: Condition[] = [];
    for (const clause of lead) {
      const at = rest.findIndex((c) => sameConditions([clause], [c]));
      if (at < 0) return undefined;
      identity.push(...rest.splice(at, 1));
    }
    // The `where` block is mandatory identity; a selector clause is optional
    // (nothing picked yet is a legitimate state) and only the FIRST clause per
    // field hoists — a duplicate is an ordinary row the renderer must keep
    // visible, not a second hidden knob. Claiming is order-tolerant (a legacy
    // flat tree may hold the clause anywhere, including last) with one carve-out:
    // a trailing COMPOUND is the rows-group candidate, never a claimable clause.
    for (const field of selectorFields) {
      const at = rest.findIndex(
        (c, i) =>
          selectorClauseField(facet, c) === field &&
          !(i === rest.length - 1 && groupChildren(c) !== undefined),
      );
      if (at >= 0) identity.push(...rest.splice(at, 1));
    }
    // Nothing claimable (a selector-backed facet before any pick): the flat rows
    // group IS the surface, and its toggle is honest — leave it untouched.
    if (identity.length === 0) return undefined;
    const tail =
      rest.length === 1 && rest[0] && groupChildren(rest[0]) !== undefined
        ? rest[0]
        : ({ all: rest } as Condition);
    const next = [...identity, tail];
    const unchanged = next.length === conds.length && next.every((c, i) => c === conds[i]);
    return unchanged ? undefined : next;
  };

  // Branch group: identity is conjoined at the top of the group itself. Only an
  // `all` compound normalizes — inside `any`, the "identity" is a disjunct and
  // means something else entirely.
  const rec = node as Record<string, unknown>;
  if (Array.isArray(rec.all)) {
    const next = canonicalize(rec.all as Condition[]);
    return next ? ({ ...rec, all: next } as Condition) : node;
  }

  // Collection: the facet's block IS the node's own condition — recognition is
  // single-hop by construction, so there is never a chain to descend.
  const cond = rec.condition as { all?: Condition[] } | undefined;
  const cs = cond?.all;
  if (!cs) return node;
  const next = canonicalize(cs);
  return next ? ({ ...rec, condition: { ...cond, all: next } } as Condition) : node;
};
