import type { Condition } from '@inixiative/json-rules';
import { groupOperator } from '../../core/tree';
import type { ViewAt } from '../surface';
import { matchFacet } from './matchFacet';
import { isPreset } from './preset';
import type { Decoration, Facet } from './types';

/** The facet a node is shown as where it stands. The root group of a tree is shown as a preset or as
 *  itself, never as a branch, which would leave only that relation's fields to pick from. */
export const facetAt = (
  scope: ViewAt,
  decoration: Decoration,
  node: Condition,
  isRoot: boolean,
): Facet | undefined => {
  const isRootGroup = isRoot && groupOperator(node) !== undefined;
  const facets = isRootGroup ? decoration.facets.filter(isPreset) : decoration.facets;
  return matchFacet(scope, { ...decoration, facets }, node);
};
