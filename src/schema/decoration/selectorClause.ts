import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { collectionSingleHop, resolvePath } from './facetPath';
import { isPreset } from './preset';
import type { Facet } from './types';

/** The declared selector field a condition belongs to, or `undefined` when it is
 *  an ordinary row. Two shapes qualify — the picked-through-a-dropdown identity
 *  of a selector-backed facet (a survey QUESTION, a badge NAME):
 *   - a leaf on a declared selector field (operator unchecked — `equals`, `in`,
 *    whatever authored it, the clause belongs to the selector, not to the rows);
 *   - a compound whose every child is a leaf on the SAME declared selector field
 *    (an internal OR — "question is Q1 or Q2" — is the selector's clause as its
 *    own block; left among the rows, the group toggle could absorb it). */
export const selectorClauseField = (facet: Facet, cond: Condition): string | undefined => {
  if (!cond || typeof cond !== 'object') return undefined;
  if ('arrayOperator' in cond || 'aggregate' in cond) return undefined;
  const declared = (field: unknown): field is string =>
    (facet.selectors ?? []).some((s) => s.field === field);
  if ('field' in cond) {
    const field = (cond as { field?: unknown }).field;
    return declared(field) ? field : undefined;
  }
  const kids = groupChildren(cond);
  if (!kids?.length) return undefined;
  const first = (kids[0] as { field?: unknown } | undefined)?.field;
  if (!declared(first)) return undefined;
  const uniform = kids.every(
    (c) =>
      c &&
      typeof c === 'object' &&
      !('arrayOperator' in c) &&
      !('aggregate' in c) &&
      (c as { field?: unknown }).field === first,
  );
  return uniform ? first : undefined;
};

export const isSelectorClause = (facet: Facet, cond: Condition): boolean =>
  selectorClauseField(facet, cond) !== undefined;

/** {@link selectorClauseField} with the positional rule the live surfaces share:
 *  a clause in the FINAL position is never the selector's — a canonical tree
 *  always ends with the rows group, so whatever sits last is the rows surface
 *  (a compound) or an ordinary row (a leaf the collapse would have nothing to
 *  present after). This keeps read and write agreeing: what renders as a row is
 *  never replaced or deleted by the dropdown. Ingest normalization is the one
 *  order-tolerant claimer and uses its own, lenient rule. */
export const selectorClauseAt = (
  facet: Facet,
  conds: Condition[],
  index: number,
): string | undefined => {
  const cond = conds[index];
  if (!cond || index === conds.length - 1) return undefined;
  return selectorClauseField(facet, cond);
};

/**
 * Whether selector identity applies to this facet at all: only where the
 * machinery can actually see the clause — a BRANCH group (identity sits at the
 * top of the group itself) or a SINGLE-hop collection (the facet's block is the
 * node's own condition). A multi-hop collection's block lives down a traversal
 * chain the builder renders as nested nodes; recognition, normalization, and
 * the write seam all stay hands-off there, so nothing is ever claimed, hidden,
 * or written at the wrong model scope. Presets are atomic: never.
 */
export const selectorsApply = (scope: ViewAt, facet: Facet): boolean => {
  if (!facet.selectors?.length || isPreset(facet)) return false;
  const resolved = resolvePath(scope, facet.path);
  if (!resolved) return false;
  if (resolved.kind === 'branch') return true;
  return resolved.kind === 'collection' && collectionSingleHop(resolved);
};
