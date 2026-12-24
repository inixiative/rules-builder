import { type Facet, isPreset, matchFacet } from '../../schema/decoration';
import type { NodeSite } from './nodeSite';

/** The facet a node is, if it is one. A preset matches a whole rule, so it can be any node; a path
 *  facet is left out where `presetsOnly` says it would match something it is not. */
export const facetOf = ({ node, scope }: NodeSite, presetsOnly = false): Facet | undefined => {
  if (!scope.decoration) return undefined;
  const { facets } = scope.decoration;
  const sought = presetsOnly ? facets.filter(isPreset) : facets;
  return matchFacet(scope.at, { ...scope.decoration, facets: sought }, node);
};
