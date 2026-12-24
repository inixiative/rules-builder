import type { Condition } from '@inixiative/json-rules';
import { isArrayNode } from '../../builder/nodes';
import { groupChildren, groupOperator } from '../../core/tree';
import { listRelationScopeAt, type ViewAt } from '../surface';
import { scopedFacetId } from './facetId';
import { matchFacet } from './matchFacet';
import { normalizeFacetShape } from './normalizeFacetShape';
import { isPreset } from './preset';
import { scopedDecoration } from './scopedDecoration';
import type { Decoration, Facet } from './types';

type Rec = Record<string, unknown>;

const isMarked = (node: Condition): boolean => (node as Rec).__facetId !== undefined;

const markedAs = (scope: ViewAt, facet: Facet, node: Condition): Condition => {
  const marked: Rec = { ...(node as Rec), __facetId: scopedFacetId(scope, facet) };
  return isMarked(node) ? node : (marked as Condition);
};

/**
 * A condition entering the builder, with each group and array rule that is a facet marked as that
 * one (`__facetId`) and put in its shape, so that a node stays the facet it was as the rows beside
 * it change. A mark already there is kept, as is the `null` of a node the user detached. It lasts
 * the session: stripMeta drops it from what is saved, and a load searches again.
 *
 * An array rule's `condition` is read with its model's own facets. A `filter` and an aggregate have
 * none.
 */
export const stampFacetIds = (
  condition: Condition,
  scope: ViewAt,
  decoration: Decoration,
): Condition => {
  const operator = groupOperator(condition);
  if (!operator && !isArrayNode(condition)) return condition;
  const facet = matchFacet(scope, decoration, condition);
  // A preset is its rule as written, so nothing in it is put in another facet's shape.
  if (facet && isPreset(facet)) return markedAs(scope, facet, condition);
  const stampChild = (child: Condition) => stampFacetIds(child, scope, decoration);
  const children = operator ? { [operator]: groupChildren(condition)?.map(stampChild) } : {};
  const node = { ...(condition as Rec), ...children } as Rec as Condition;
  const shaped = facet && !isMarked(node) ? normalizeFacetShape(scope, facet, node) : node;
  const stamped = (facet ? markedAs(scope, facet, shaped) : node) as Rec;

  const list = listRelationScopeAt(scope, stamped.field as string | undefined);
  const own = list && scopedDecoration(decoration, list.target.mapName, list.target.modelName);
  if (!own || stamped.condition === undefined) return stamped as Condition;
  const elements = stampFacetIds(stamped.condition as Condition, list.at, own);
  return { ...stamped, condition: elements } as Condition;
};
