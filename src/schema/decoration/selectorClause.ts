import type { Condition } from '@inixiative/json-rules';
import { uniq } from 'es-toolkit';
import { isAggregateNode, isArrayNode } from '../../builder/nodes';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { resolvePath } from './facetPath';
import { isPreset } from './preset';
import type { Facet } from './types';

/** The column a rule compares. An array or an aggregate rule compares none: its field is a list. */
const comparedColumn = (rule: Condition): unknown =>
  isArrayNode(rule) || isAggregateNode(rule)
    ? undefined
    : (rule as { field?: unknown } | null)?.field;

/** The selector field a clause is on, whatever its operator: a rule on that field, or a group of
 *  rules all on it ("question is Q1 or Q2"). `undefined` for an ordinary row. */
export const selectorClauseField = (facet: Facet, clause: Condition): string | undefined => {
  const columns = uniq((groupChildren(clause) ?? [clause]).map(comparedColumn));
  const selector = facet.selectors?.find(({ field }) => field === columns[0]);
  return columns.length === 1 ? selector?.field : undefined;
};

/** Whether the facet's selectors can be read and written: where its block is the node's own, a
 *  branch or a collection over one list. Over more, the block is an inner rule's. */
export const selectorsApply = (scope: ViewAt, facet: Facet): boolean => {
  if (!facet.selectors?.length || isPreset(facet)) return false;
  const resolved = resolvePath(scope, facet.path);
  return resolved?.kind === 'branch' || (resolved?.kind === 'collection' && resolved.singleHop);
};
