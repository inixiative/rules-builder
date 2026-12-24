import type { Condition } from '@inixiative/json-rules';
import {
  type Facet,
  facetBlockOf,
  retargetTypedValueRows,
  selectorsApply,
} from '../../schema/decoration';
import { buildFacetRowsGroup } from './buildFacetRowsGroup';
import { buildGroup } from './buildGroup';
import type { Rec } from './context';
import { enclosedPath } from './encloseInArrayRules';
import { facetSelectorControls } from './facetSelectorControls';
import { targetIssues } from './issues';
import type { NodeSite } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import type { Scope } from './scope';
import { subConditionSite } from './subConditionSite';
import { warnOnlyWhenAuthored } from './warnOnlyWhenAuthored';

type ArrayConditionControls = Pick<
  ArrayNode,
  'condition' | 'selectors' | 'selectorClauses' | 'setSelectorClause'
>;

/** Shown where no target refuses one (json-rules decides), and where the rule has one. */
const showsCondition = (site: NodeSite): boolean => {
  const rec = site.node as Rec;
  if (rec.condition !== undefined) return true;
  const withBlank: Rec = { ...rec, condition: { all: [] } };
  return !targetIssues(site, withBlank as Condition).some(
    ({ path }) => path === `${enclosedPath(site.scope)}.condition`,
  );
};

/** An array rule's condition over its elements, with a facet's selectors lifted out of it. */
export const arrayConditionControls = (
  site: NodeSite,
  elements: Scope,
  facet: Facet | undefined,
): ArrayConditionControls => {
  if (!showsCondition(site)) return {};
  const { at } = site.scope;
  const sub = subConditionSite(site, 'condition', elements);
  const block = facet && facetBlockOf(at, facet, site.node);
  const condition = block
    ? buildFacetRowsGroup(sub, block)
    : warnOnlyWhenAuthored((site.node as Rec).condition, buildGroup(sub));
  if (!facet || !selectorsApply(at, facet)) return { condition };

  // Another custom field may hold another type, so the rows move to the column that holds it.
  const commit = (next: Condition) =>
    sub.ctx.commit(retargetTypedValueRows(at, facet, next, elements.fields));
  return {
    condition,
    ...facetSelectorControls({ ...sub, ctx: { ...sub.ctx, commit } }, facet, block),
  };
};
