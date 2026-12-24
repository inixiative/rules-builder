import type { Condition } from '@inixiative/json-rules';
import { type Facet, retargetTypedValueRows, selectorsApply } from '../../schema/decoration';
import { isAggregateNode } from '../nodes';
import { buildGroup } from './buildGroup';
import type { Rec } from './context';
import { clearSyntheticEmpty } from './emptyGroup';
import { facetBlockOf, facetRows } from './facetBlock';
import type { NodeSite } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import type { Scope } from './scope';
import { makeSetSelectorClause, selectorClauseNodes } from './selectorClauses';
import { subSite } from './subSite';

type ConditionSurface = Pick<
  ArrayNode,
  'condition' | 'selectors' | 'selectorClauses' | 'setSelectorClause'
>;

/** An array rule's condition over its elements, with a facet's selectors lifted out of it. */
export const conditionSurface = (
  site: NodeSite,
  elements: Scope,
  facet: Facet | undefined,
): ConditionSurface => {
  const { at } = site.scope;
  // Facets are recognized among an element rule's rows, never in what an aggregate reads.
  const sub = subSite(
    site,
    'condition',
    isAggregateNode(site.node) ? { ...elements, decoration: undefined } : elements,
  );
  const block = facet && facetBlockOf(at, facet, site.node);
  const condition = block
    ? facetRows(sub, block)
    : clearSyntheticEmpty((site.node as Rec).condition, buildGroup(sub));
  if (!facet || !selectorsApply(at, facet)) return { condition };

  // Another custom field may hold another type, so the rows move to the column that holds it.
  const commit = (next: Condition) =>
    sub.ctx.commit(retargetTypedValueRows(at, facet, next, elements.fields));
  const setSelectorClause = makeSetSelectorClause(facet, sub.node, commit);
  return {
    condition,
    selectors: facet.selectors,
    setSelectorClause,
    selectorClauses:
      block &&
      selectorClauseNodes({ ...sub, ctx: { ...sub.ctx, commit } }, block, setSelectorClause),
  };
};
