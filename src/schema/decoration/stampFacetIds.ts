import { type Condition, readScopeRef } from '@inixiative/json-rules';
import { mapValues } from 'es-toolkit';
import { isAggregateNode, isArrayNode, isIfNode } from '../../builder/nodes';
import {
  groupChildren,
  groupOperator,
  normalizeGroups,
  type SubConditionKey,
} from '../../core/tree';
import { listRelationScopeAt, type ViewAt } from '../surface';
import { facetAt } from './facetAt';
import { facetBlockOf } from './facetBlock';
import { scopedFacetId } from './facetId';
import { normalizeFacetShape } from './normalizeFacetShape';
import { isPreset } from './preset';
import { modelFacets, withoutFacets } from './scopedDecoration';
import type { Decoration, Facet } from './types';

type Rec = Record<string, unknown>;

/** Where a node stands: the scope its fields are read in, those around it, and the facets it may
 *  be. */
type Place = { scope: ViewAt; ancestors: ViewAt[]; decoration: Decoration };

const stampFacet = (node: Condition, facet: Facet, scope: ViewAt): Condition => {
  if ((node as Rec).__facetId !== undefined) return node;
  // A preset is its rule as written, so it has no other shape to be put in.
  const shaped = isPreset(facet) ? node : normalizeFacetShape(facet, node);
  const stamped: Rec = { ...(shaped as Rec), __facetId: scopedFacetId(scope, facet) };
  return stamped as Condition;
};

const stampSubConditions = (
  node: Condition,
  keys: SubConditionKey[],
  stamp: (child: Condition) => Condition,
): Condition =>
  mapValues(node as Rec, (child, key) =>
    keys.some((sub) => sub === key) && child !== undefined ? stamp(child as Condition) : child,
  ) as Condition;

/** A group's rules, each in its place. The one at `rowsIndex` is the rows of the facet around it,
 *  which the builder shows as themselves. */
const stampRules = (group: Condition, place: Place, rowsIndex?: number): Condition => {
  const rules = groupChildren(group)?.map((rule, i) =>
    i === rowsIndex ? stampRules(rule, place) : stampNode(rule, place),
  );
  return { ...(group as Rec), [groupOperator(group) as string]: rules } as Condition;
};

/** The elements of the list a rule is over. Its model's facets are offered in an array rule's
 *  `condition`, and none in a `filter` or in an aggregate. */
const stampElements = (rule: Condition, place: Place, facet: Facet | undefined): Condition => {
  const { scope, decoration } = place;
  const around = [...place.ancestors, scope];
  const named = readScopeRef((rule as { field?: string }).field ?? '', around);
  const list = 'scope' in named ? listRelationScopeAt(named.scope, named.path) : undefined;
  if (!list) return rule;

  const { mapName, modelName } = list.target;
  const facets = isArrayNode(rule) ? modelFacets(decoration, mapName, modelName) : [];
  const elements: Place = {
    scope: list.at,
    ancestors: around,
    decoration: { ...decoration, facets },
  };
  const filtered = stampSubConditions(rule, ['filter'], (root) =>
    stampNode(root, { ...elements, decoration: withoutFacets(decoration) }, true),
  );
  const block = facet && facetBlockOf(scope, facet, rule);
  return stampSubConditions(filtered, ['condition'], (root) =>
    block ? stampRules(root, elements, block.rowsIndex) : stampNode(root, elements, true),
  );
};

const stampNode = (node: Condition, place: Place, isRoot = false): Condition => {
  const isIf = isIfNode(node);
  const isGroup = groupOperator(node) !== undefined;
  if (!isIf && !isGroup && !isArrayNode(node) && !isAggregateNode(node)) return node;

  const { scope, decoration } = place;
  const facet = facetAt(scope, decoration, node, isRoot);
  const stamped = facet ? stampFacet(node, facet, scope) : node;
  if (facet && isPreset(facet)) return stamped;
  if (isIf)
    return stampSubConditions(node, ['if', 'then', 'else'], (slot) => stampNode(slot, place));
  if (!isGroup) return stampElements(stamped, place, facet);
  return stampRules(stamped, facet ? { ...place, decoration: withoutFacets(decoration) } : place);
};

/**
 * A condition entering the builder, with each node the builder shows as a facet stamped with that
 * one's id (`__facetId`) and put in its shape, so that it stays the facet it was as the rows beside
 * it change. A stamp already there is kept, as is the `null` of a node the user detached. It lasts
 * the session: stripMeta drops it from what is saved, and a load searches again.
 */
export const stampFacetIds = (
  condition: Condition,
  scope: ViewAt,
  decoration: Decoration,
): Condition => stampNode(normalizeGroups(condition), { scope, ancestors: [], decoration }, true);
