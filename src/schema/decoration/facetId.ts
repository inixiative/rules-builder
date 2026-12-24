import type { Condition } from '@inixiative/json-rules';
import { type ViewAt, visitOf } from '../surface';
import { canonicalKey } from './canonical';
import type { Facet } from './types';

/** A facet's id: its picker entry's name, and a renderer's option value and key. The fixed `where`
 *  is part of it; `defaultWhere`, which the user may change, is not. */
export const facetId = ({ path = '', where, condition }: Facet): string => {
  if (condition !== undefined) return `#preset:${canonicalKey(condition as Condition)}`;
  return where ? `${path}#${canonicalKey(where)}` : path;
};

/** The id a node is stamped with: {@link facetId} under the `map:Model` it was matched at, since
 *  another model's facet may have the same one. */
export const scopedFacetId = (scope: ViewAt, facet: Facet): string => {
  const visit = visitOf(scope);
  return `${visit ? `${visit.mapName}:${visit.model}` : scope.at}/${facetId(facet)}`;
};
