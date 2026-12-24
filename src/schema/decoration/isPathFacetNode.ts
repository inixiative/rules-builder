import type { Condition } from '@inixiative/json-rules';
import { isAggregateNode, isArrayNode } from '../../builder/nodes';
import { groupChildren, isPathAtOrUnder } from '../../core/tree';
import type { ViewAt } from '../surface';
import { claimClauses } from './canonical';
import { blockOf, conjoinedClauses, whereConditions } from './clauses';
import { facetParts } from './facetParts';
import { type CollectionResolved, resolvePath } from './facetPath';
import type { Facet } from './types';

const fieldOf = (rule: Condition): string | undefined => {
  const { field } = (rule ?? {}) as { field?: unknown };
  return typeof field === 'string' ? field : undefined;
};

/** The rules a node holds in its groups, at any depth. A load moves a rule from one group to
 *  another, never out of them, so what is asked of these has one answer before it and after. */
const rulesIn = (node: Condition): Condition[] => groupChildren(node)?.flatMap(rulesIn) ?? [node];

/** Without a fixed `where`, a branch is a group that has a rule of its own or a pick, with every
 *  rule in it on the branch's fields. */
const isBranchNode = (facet: Facet, prefix: string, node: Condition): boolean => {
  const where = whereConditions(facet.where);
  if (where.length) return claimClauses(where, conjoinedClauses(node)) !== undefined;
  const hasOwnRule = groupChildren(node)?.some((clause) => fieldOf(clause) !== undefined);
  if (!hasOwnRule && !facetParts(facet, conjoinedClauses(node)).selectorClauses.length)
    return false;
  return rulesIn(node).every((rule) => fieldOf(rule)?.startsWith(`${prefix}.`) !== false);
};

const readsAnyOf = (node: Condition, columns: string[]): boolean =>
  rulesIn(blockOf(node)).some((rule) => {
    const field = fieldOf(rule);
    return field !== undefined && columns.some((column) => isPathAtOrUnder(field, column));
  });

const valueColumns = ({ typedValue }: Facet, elementLeaf: string): string[] => [
  elementLeaf,
  ...Object.values(typedValue?.types ?? {}),
];

/** Without a fixed `where`, a rule over the list is the facet if it reads the facet's value or a
 *  selector's field. A facet that is the whole list is any rule over it. */
const isCollectionNode = (
  facet: Facet,
  { listPath, elementLeaf, inner }: CollectionResolved,
  node: Condition,
): boolean => {
  if (fieldOf(node) !== listPath || inner) return false;
  const where = whereConditions(facet.where);
  if (where.length) return claimClauses(where, conjoinedClauses(blockOf(node))) !== undefined;
  if (!elementLeaf) return true;
  const selected = (facet.selectors ?? []).map(({ field }) => field);
  return readsAnyOf(node, [...valueColumns(facet, elementLeaf), ...selected]);
};

/** Whether a node is what a path facet stands for. An aggregate is none, though it may be over the
 *  same list. */
export const isPathFacetNode = (scope: ViewAt, facet: Facet, node: Condition): boolean => {
  const resolved = resolvePath(scope, facet.path);
  if (!resolved || isAggregateNode(node)) return false;
  if (resolved.kind === 'branch') return isBranchNode(facet, resolved.prefix, node);
  if (resolved.kind === 'collection') return isCollectionNode(facet, resolved, node);
  return fieldOf(node) === resolved.path && !isArrayNode(node);
};

/** Whether a rule over a list reads the value of the facet itself, not only a selector's field. */
export const readsFacetValue = (scope: ViewAt, facet: Facet, node: Condition): boolean => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'collection' || !resolved.elementLeaf) return false;
  return readsAnyOf(node, valueColumns(facet, resolved.elementLeaf));
};
