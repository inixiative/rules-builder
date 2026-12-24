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
import { type FacetBlock, facetBlockOf } from './facetBlock';
import { scopedFacetId } from './facetId';
import { normalizeFacetShape } from './normalizeFacetShape';
import { isPreset } from './preset';
import { modelFacets, withoutFacets } from './scopedDecoration';
import type { Decoration, Facet } from './types';

type Rec = Record<string, unknown>;

/** Where a node stands: the scope its fields are read in, those around it, and the facets it may
 *  be. */
export type Place = { scope: ViewAt; ancestors: ViewAt[]; decoration: Decoration };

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
    keys.some((sub) => sub === key) ? stamp(child as Condition) : child,
  ) as Condition;

/** A group's rules, each in its place. Of a facet's `block`, the builder hides the fixed clauses and
 *  shows the rows as themselves, so neither is another facet. */
const stampRules = (group: Condition, place: Place, block?: FacetBlock): Condition => {
  const whereCount = block ? block.rowsIndex - block.selectorClauses.length : 0;
  const rules = groupChildren(group)?.map((rule, i) => {
    if (i < whereCount) return rule;
    return i === block?.rowsIndex ? stampRules(rule, place) : stampNode(rule, place);
  });
  return { ...(group as Rec), [groupOperator(group) as string]: rules } as Condition;
};

/** The elements of the list a rule is over. Its model's facets are offered in an array rule's
 *  `condition`, and none in a `filter` or in an aggregate. */
const stampElements = (rule: Condition, place: Place, block?: FacetBlock): Condition => {
  const { scope, decoration } = place;
  const around = [...place.ancestors, scope];
  const named = readScopeRef((rule as { field?: string }).field ?? '', around);
  const list = 'scope' in named ? listRelationScopeAt(named.scope, named.path) : undefined;
  if (!list) return rule;

  const { mapName, modelName } = list.target;
  const facets = isArrayNode(rule) ? modelFacets(decoration, mapName, modelName) : [];
  const plain: Place = { scope: list.at, ancestors: around, decoration: withoutFacets(decoration) };
  const faceted: Place = { ...plain, decoration: { ...decoration, facets } };
  const filtered = stampSubConditions(rule, ['filter'], (root) => stampNode(root, plain, true));
  return stampSubConditions(filtered, ['condition'], (root) =>
    block ? stampRules(root, faceted, block) : stampNode(root, faceted, true),
  );
};

/** {@link stampFacetIds} for a node of a tree. `isRoot` is for the one at the top of it. */
export const stampNode = (node: Condition, place: Place, isRoot = false): Condition => {
  if (typeof node !== 'object' || node === null) return node;

  const { scope, decoration } = place;
  const facet = facetAt(scope, decoration, node, isRoot);
  const stamped = facet ? stampFacet(node, facet, scope) : node;
  if (facet && isPreset(facet)) return stamped;
  if (isIfNode(node))
    return stampSubConditions(node, ['if', 'then', 'else'], (slot) => stampNode(slot, place));
  const block = facet && facetBlockOf(scope, facet, stamped);
  if (isArrayNode(node) || isAggregateNode(node)) return stampElements(stamped, place, block);
  if (!groupOperator(node)) return stamped;
  const inside = facet ? { ...place, decoration: withoutFacets(decoration) } : place;
  return stampRules(stamped, inside, block);
};

/**
 * A condition entering the builder, with each node the builder shows as a facet stamped with that
 * one's id (`__facetId`) and put in its shape, so that it stays the facet it was as its rows change.
 * A stamp already there is kept, as is the `null` of a node the user detached. It lasts the session:
 * stripMeta drops it from what is saved, and a load searches again.
 */
export const stampFacetIds = (
  condition: Condition,
  scope: ViewAt,
  decoration: Decoration,
): Condition => stampNode(normalizeGroups(condition), { scope, ancestors: [], decoration }, true);
