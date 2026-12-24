import { type Facet, facetAt } from '../../schema/decoration';
import type { NodeSite } from './nodeSite';

export const facetOf = ({ node, path, scope }: NodeSite): Facet | undefined =>
  scope.decoration && !scope.isInPreset
    ? facetAt(scope.at, scope.decoration, node, path.length === 0)
    : undefined;
