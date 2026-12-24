import type { Condition } from '@inixiative/json-rules';
import { maxBy, partition, sortBy } from 'es-toolkit';
import { isAggregateNode, isArrayNode } from '../../builder/nodes';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { canonicalKey, claimClauses, isLeadingPrefix } from './canonical';
import { facetId, scopedFacetId } from './facetId';
import { type CollectionResolved, resolvePath } from './facetPath';
import { blockOf, conjoinedClauses, whereConditions } from './identity';
import { fillVariables, isPreset, templateOf, variableSlots } from './preset';
import { selectorClauseField } from './selectorClause';
import { matchesValueField } from './typedValue';
import type { Decoration, Facet } from './types';

/** The fields of the rules among `conditions`; a group has none of its own. */
const fieldsOf = (conditions: Condition[]): string[] =>
  conditions.flatMap((condition) => (condition as { field?: string } | null)?.field ?? []);

/** The preset a node is, whole, but for the values of its variables. The one with the fewest
 *  variables says the most about it: a fixed `100` beats a variable one on a rule of 100. */
const matchPreset = (presets: Facet[], node: Condition): Facet | undefined => {
  const saved = canonicalKey(node);
  const matching = presets.filter(
    (preset) => canonicalKey(fillVariables(templateOf(preset), node)) === saved,
  );
  return sortBy(matching, [(preset) => variableSlots(templateOf(preset)).length, facetId])[0];
};

/** A branch without a `where` is any group with rules, all of them on the branch's fields. */
const isBranchNode = (facet: Facet, prefix: string, node: Condition): boolean => {
  const where = whereConditions(facet.where);
  if (where.length) return isLeadingPrefix(where, conjoinedClauses(node));
  const fields = fieldsOf(groupChildren(node) ?? []);
  return fields.length > 0 && fields.every((field) => field.startsWith(`${prefix}.`));
};

/** Without a `where`, a rule over the list is the facet only if it shows something of its own: a row
 *  on its value column, among the clauses or in the rows group that ends them, or a picked
 *  selector. A facet that is the whole list has nothing to show. */
const isCollectionNode = (
  facet: Facet,
  { listPath, elementLeaf, singleHop }: CollectionResolved,
  node: Condition,
): boolean => {
  if (fieldsOf([node])[0] !== listPath || !singleHop) return false;
  const block = blockOf(node);
  const where = whereConditions(facet.where);
  if (where.length) return claimClauses(where, conjoinedClauses(block)) !== undefined;
  if (!elementLeaf) return true;
  const clauses = groupChildren(block) ?? [];
  if (clauses.some((clause) => selectorClauseField(facet, clause))) return true;
  const typedColumns = facet.selectors?.length ? Object.values(facet.typedValue?.types ?? {}) : [];
  const columns = [elementLeaf.slice(elementLeaf.lastIndexOf('.') + 1), ...typedColumns];
  const rows = [...clauses, ...clauses.slice(-1).flatMap((last) => groupChildren(last) ?? [])];
  return fieldsOf(rows).some((field) => columns.some((column) => matchesValueField(field, column)));
};

/** An aggregate is no path facet, though it may be over the same list. */
const isPathFacetNode = (scope: ViewAt, facet: Facet, node: Condition): boolean => {
  const resolved = resolvePath(scope, facet.path);
  if (!resolved || isAggregateNode(node)) return false;
  if (resolved.kind === 'branch') return isBranchNode(facet, resolved.prefix, node);
  if (resolved.kind === 'collection') return isCollectionNode(facet, resolved, node);
  return fieldsOf([node])[0] === resolved.path && !isArrayNode(node);
};

const recognize = (scope: ViewAt, facets: Facet[], node: Condition): Facet | undefined => {
  const [presets, pathFacets] = partition(facets, isPreset);
  const preset = matchPreset(presets, node);
  if (preset) return preset;
  const matching = pathFacets.filter((facet) => isPathFacetNode(scope, facet, node));
  const isOverList = blockOf(node) !== node;
  return isOverList ? maxBy(matching, ({ where }) => whereConditions(where).length) : matching[0];
};

/**
 * The facet a saved node is, so a renderer can show the named entry again.
 *
 * A node may carry `__facetId`, the session's own mark ({@link stampFacetIds}): `null` for one the
 * user detached, which is no facet, or the id of the facet it was. That decides which facet a node
 * is where it could be several. It never makes one of a node that has stopped being it, so an edit
 * that removes what the facet stands on shows as one.
 */
export const matchFacet = (
  scope: ViewAt,
  { facets }: Decoration,
  node: Condition,
): Facet | undefined => {
  const stamp = (node as { __facetId?: string | null }).__facetId;
  if (stamp === null) return undefined;
  const stamped = stamp && facets.find((facet) => scopedFacetId(scope, facet) === stamp);
  return (stamped && recognize(scope, [stamped], node)) || recognize(scope, facets, node);
};
