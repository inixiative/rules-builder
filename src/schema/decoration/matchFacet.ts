import type { Condition } from '@inixiative/json-rules';
import { orderBy, partition, sortBy } from 'es-toolkit';
import type { ViewAt } from '../surface';
import { canonicalKey } from './canonical';
import { whereConditions } from './clauses';
import { facetId, scopedFacetId } from './facetId';
import { isPathFacetNode, readsFacetValue } from './isPathFacetNode';
import { fillSlotsFrom, isPreset, templateOf, variableSlots } from './preset';
import type { Decoration, Facet } from './types';

/** The preset a node is, whole, but for the values of its variables. The one with the fewest
 *  variables says the most about it: a fixed `100` beats a variable one on a rule of 100. */
const matchPreset = (presets: Facet[], node: Condition): Facet | undefined => {
  const saved = canonicalKey(node);
  const matching = presets.filter(
    (preset) => canonicalKey(fillSlotsFrom(templateOf(preset), node)) === saved,
  );
  return sortBy(matching, [(preset) => variableSlots(templateOf(preset)).length, facetId])[0];
};

/** The path facet that says the most about a node: by the clauses of its fixed `where`, then by a
 *  row on its own value, then by how far its path goes (`account.region` over `account`). */
const matchPathFacet = (scope: ViewAt, facets: Facet[], node: Condition): Facet | undefined =>
  orderBy(
    facets.filter((facet) => isPathFacetNode(scope, facet, node)),
    [
      ({ where }) => whereConditions(where).length,
      (facet) => readsFacetValue(scope, facet, node),
      ({ path = '' }) => path.split('.').length,
    ],
    ['desc', 'desc', 'desc'],
  )[0];

const matchAmong = (scope: ViewAt, facets: Facet[], node: Condition): Facet | undefined => {
  const [presets, pathFacets] = partition(facets, isPreset);
  return matchPreset(presets, node) ?? matchPathFacet(scope, pathFacets, node);
};

/**
 * The facet a saved node is, so a renderer can show the named entry again.
 *
 * A node may carry `__facetId`, the session's own stamp ({@link stampFacetIds}): `null` for one the
 * user detached, which is no facet, or the id of the facet it was. That decides which facet a node
 * is where it could be several. A node that has stopped being that one is another facet, or none, so
 * an edit that removes what the facet stands on shows.
 */
export const matchFacet = (
  scope: ViewAt,
  { facets }: Decoration,
  node: Condition,
): Facet | undefined => {
  const stamp = (node as { __facetId?: string | null }).__facetId;
  if (stamp === null) return undefined;
  const stamped = stamp && facets.find((facet) => scopedFacetId(scope, facet) === stamp);
  return (stamped && matchAmong(scope, [stamped], node)) || matchAmong(scope, facets, node);
};
