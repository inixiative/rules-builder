import { type ViewAt, visitOf } from '../surface';
import { canonical } from './canonical';
import type { Facet } from './types';

/** Scope-qualified stamp: the resolved `map:Model` of the matching lens (bridges
 *  make bare model names ambiguous). A foreign stamp resolves to no facet and
 *  falls through to an ordinary search. */
export const scopedFacetId = (scope: ViewAt, facet: Facet): string => {
  const visit = visitOf(scope);
  return `${visit ? `${visit.mapName}:${visit.model}` : scope.at}/${facetId(facet)}`;
};

/** A stable id — the selector option value and React key. Only the *fixed* `where`
 *  folds in (it is identity); `defaultWhere` is editable, so it never does. The
 *  `where` is canonicalized (like every comparison here) so key order doesn't
 *  yield different ids for structurally identical wheres. Unscoped by design —
 *  it is also the picker field name; the scope prefix lives on the stamp. */
export const facetId = (facet: Facet): string => {
  if (facet.condition !== undefined) return `#preset:${JSON.stringify(canonical(facet.condition))}`;
  return facet.where
    ? `${facet.path}#${JSON.stringify(canonical(facet.where))}`
    : (facet.path ?? '');
};
