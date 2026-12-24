import { type Facet, facetAt } from '../../schema/decoration';
import type { NodeSite } from './nodeSite';

/** The facet a node is, if it is one. */
export const facetOf = ({ node, path, scope }: NodeSite): Facet | undefined =>
  scope.decoration && facetAt(scope.at, scope.decoration, node, path.length === 0);
