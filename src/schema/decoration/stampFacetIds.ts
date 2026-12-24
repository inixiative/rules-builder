import type { Condition } from '@inixiative/json-rules';
import { isUndefined, mapValues, omitBy, pick } from 'es-toolkit';
import { isAggregateNode, isArrayNode, isIfNode } from '../../builder/nodes';
import { groupChildren, groupOperator, type SubConditionKey } from '../../core/tree';
import { listRelationScopeAt, type ViewAt } from '../surface';
import { facetAt } from './facetAt';
import { facetBlockOf } from './facetBlock';
import { scopedFacetId } from './facetId';
import { normalizeFacetShape } from './normalizeFacetShape';
import { isPreset } from './preset';
import { modelFacets, withoutFacets } from './scopedDecoration';
import type { Decoration, Facet } from './types';

type Rec = Record<string, unknown>;

/** Where a node stands: what its fields may name, the facets it may be, and the group there that
 *  holds the rows of the facet around it, which is shown as itself. */
type Place = { scope: ViewAt; decoration: Decoration; rows?: Condition };

const stampFacet = (node: Condition, facet: Facet, scope: ViewAt): Condition => {
  if ((node as Rec).__facetId !== undefined) return node;
  // A preset is its rule as written, so it has no other shape to be put in.
  const shaped = isPreset(facet) ? node : normalizeFacetShape(facet, node);
  const stamped: Rec = { ...(shaped as Rec), __facetId: scopedFacetId(scope, facet) };
  return stamped as Condition;
};

const stampKeys = (
  node: Condition,
  keys: SubConditionKey[],
  stamp: (child: Condition) => Condition,
): Condition => {
  const rec = node as Rec;
  const held = omitBy(pick(rec, keys), isUndefined);
  return { ...rec, ...mapValues(held, (child) => stamp(child as Condition)) } as Condition;
};

/** The elements of the list a rule is over. Its model's facets are offered in an array rule's
 *  `condition`, and none in a `filter` or in an aggregate. */
const stampElements = (
  rule: Condition,
  { scope, decoration }: Place,
  facet: Facet | undefined,
): Condition => {
  const list = listRelationScopeAt(scope, (rule as { field?: string }).field);
  if (!list) return rule;
  const { mapName, modelName } = list.target;
  const facets = isArrayNode(rule) ? modelFacets(decoration, mapName, modelName) : [];
  const filtered = stampKeys(rule, ['filter'], (root) =>
    stampFacetIds(root, list.at, withoutFacets(decoration)),
  );
  const rows = facet && facetBlockOf(scope, facet, rule)?.rows;
  const inside: Place = { scope: list.at, decoration: { ...decoration, facets }, rows };
  return stampKeys(filtered, ['condition'], (root) => stampNode(root, inside, true));
};

const stampNode = (node: Condition, place: Place, isRoot = false): Condition => {
  if (isIfNode(node))
    return stampKeys(node, ['if', 'then', 'else'], (slot) => stampNode(slot, place));
  const operator = groupOperator(node);
  if (!operator && !isArrayNode(node) && !isAggregateNode(node)) return node;

  const { scope, decoration } = place;
  const facet = node === place.rows ? undefined : facetAt(scope, decoration, node, isRoot);
  const stamped = facet ? stampFacet(node, facet, scope) : node;
  if (facet && isPreset(facet)) return stamped;
  if (!operator) return stampElements(stamped, place, facet);
  // No facet is offered inside a branch.
  const inside = facet ? { scope, decoration: withoutFacets(decoration) } : place;
  const children = groupChildren(stamped)?.map((child) => stampNode(child, inside));
  const rebuilt: Rec = { ...(stamped as Rec), [operator]: children };
  return rebuilt as Condition;
};

/**
 * A condition entering the builder, with each group and array rule that is a facet marked as that
 * one (`__facetId`) and put in its shape, so that a node stays the facet it was as the rows beside
 * it change. A mark already there is kept, as is the `null` of a node the user detached. It lasts
 * the session: stripMeta drops it from what is saved, and a load searches again.
 */
export const stampFacetIds = (
  condition: Condition,
  scope: ViewAt,
  decoration: Decoration,
): Condition => stampNode(condition, { scope, decoration }, true);
