import type { Condition } from '@inixiative/json-rules';
import { isAggregateNode, isArrayNode } from '../../builder/nodes';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { resolveFacet } from './facetPath';
import type { Facet } from './types';

/** The column a rule compares. An array or an aggregate rule compares none: its field is a list. */
const comparedColumn = (rule: Condition): unknown =>
  isArrayNode(rule) || isAggregateNode(rule)
    ? undefined
    : (rule as { field?: unknown } | null)?.field;

/** The selector field a clause is on, whatever its operator: a rule on that field, or a group of
 *  rules all on it ("question is Q1 or Q2"). `undefined` for an ordinary row. */
export const selectorClauseField = (facet: Facet, clause: Condition): string | undefined => {
  const [first, ...rest] = (groupChildren(clause) ?? [clause]).map(comparedColumn);
  if (rest.some((column) => column !== first)) return undefined;
  return facet.selectors?.find(({ field }) => field === first)?.field;
};

/** Whether the facet's selectors can be read and written: where its block is the node's own, a
 *  branch or a collection over one list. Over more, the block is an inner rule's. */
export const selectorsApply = (scope: ViewAt, facet: Facet): boolean => {
  if (!facet.selectors?.length) return false;
  const resolved = resolveFacet(scope, facet);
  return resolved?.kind === 'branch' || (resolved?.kind === 'collection' && !resolved.inner);
};
