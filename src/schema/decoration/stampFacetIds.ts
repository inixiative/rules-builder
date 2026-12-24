import type { Condition } from '@inixiative/json-rules';
import { groupOperator } from '../../core/tree';
import { listRelationScopeAt, type ViewAt } from '../surface';
import { scopedFacetId } from './facetId';
import { matchFacet } from './matchFacet';
import { normalizeFacetShape } from './normalizeFacetShape';
import { isPreset } from './preset';
import { scopedDecoration } from './scopedDecoration';
import type { Decoration } from './types';

/**
 * Ingest pass: stamp every recognizable node with its facet's id — `__facetId`,
 * the node's own session facet state (id = attached; `null` = detached to raw;
 * absent = open to search). Stamping pins recognition by id for the session, so
 * a node's facet-hood can't silently re-derive differently as siblings change.
 * Already-stamped (including detached) nodes pass through untouched. Session
 * meta only: stripMeta drops the key before `value` emits, so a saved rule
 * always reloads via a fresh search. Stamps are scope-qualified. The walk
 * re-anchors at each array node's `condition` with the related model's own
 * facets; `filter` and aggregate windows carry no facet machinery.
 */
export const stampFacetIds = (
  condition: Condition,
  scope: ViewAt,
  decoration: Decoration,
): Condition => {
  if (!condition || typeof condition !== 'object') return condition;
  let next = { ...(condition as Record<string, unknown>) };
  const operator = groupOperator(condition);
  if (operator)
    next[operator] = (next[operator] as Condition[]).map((c) =>
      stampFacetIds(c, scope, decoration),
    );
  if ((operator !== undefined || 'arrayOperator' in next) && next.__facetId === undefined) {
    const facet = matchFacet(scope, decoration, next as Condition);
    if (facet) {
      if (!isPreset(facet))
        next = normalizeFacetShape(scope, facet, next as Condition) as Record<string, unknown>;
      next.__facetId = scopedFacetId(scope, facet);
    }
  }
  // Re-anchor after normalization so inner nodes stamp at final positions.
  if ('arrayOperator' in next && next.condition !== undefined) {
    const rel = listRelationScopeAt(scope, next.field as string | undefined);
    const scoped = rel
      ? scopedDecoration(decoration, rel.target.mapName, rel.target.modelName)
      : undefined;
    if (rel && scoped) next.condition = stampFacetIds(next.condition as Condition, rel.at, scoped);
  }
  return next as Condition;
};
