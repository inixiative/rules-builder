import { isAggregateNode } from '../../core/nodes';
import { aggregateControl } from './aggregateControl';
import type { AggregateList } from './aggregateReading';
import { arrayConditionControls } from './arrayConditionControls';
import { arrayFieldControl } from './arrayFieldControl';
import { arrayOperatorControl, arrayShapeOf } from './arrayOperatorControl';
import { arrayWindowControls } from './arrayWindowControls';
import { atomicWhenPreset } from './atomicWhenPreset';
import type { Rec } from './context';
import { elementScopesOf } from './elementScopes';
import { facetModeControl } from './facetModeControl';
import { facetOf } from './facetOf';
import { fieldChoices } from './fieldOptions';
import { hoistBadge } from './hoistBadge';
import { isRuleValid } from './issues';
import { listFieldOf } from './listField';
import { makeRemove } from './makeRemove';
import { nodeId } from './nodeId';
import { commitNode, type NodeSite } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import { siteWithin } from './siteWithin';

export const buildArray = (site: NodeSite): ArrayNode => {
  const { node, path, depth, scope } = site;
  const rec = node as Rec;
  const facet = facetOf(site);
  const listField = listFieldOf(site);
  const elements = elementScopesOf(siteWithin(site, facet), listField, facet);
  const list: AggregateList = { field: listField.field, elements: elements?.plain };
  const { options, scopes } = fieldChoices(site, listField.name);

  const aggregate = isAggregateNode(node) ? aggregateControl(site, list) : undefined;
  const shape = arrayShapeOf(rec.arrayOperator as string | undefined);
  const readsElements = aggregate !== undefined || shape !== 'none';

  const array: ArrayNode = {
    kind: 'array',
    id: nodeId(site),
    path,
    depth,
    relation: listField.relation,
    field: arrayFieldControl(site, listField, list, options),
    hoist: hoistBadge(facet, scope.fields, listField.name ?? ''),
    facetMode: facetModeControl(site, facet),
    arrayOperator: aggregate
      ? undefined
      : arrayOperatorControl(site, listField, facet !== undefined),
    aggregate,
    count:
      shape === 'count'
        ? {
            value: rec.count as number | undefined,
            set: (count) => commitNode(site, { ...rec, count }),
          }
        : undefined,
    ...(elements &&
      readsElements &&
      arrayConditionControls(site, aggregate ? elements.plain : elements.faceted, facet)),
    ...arrayWindowControls(site, list),
    scopes,
    valid: isRuleValid(site) && (!aggregate || (aggregate.field.valid && aggregate.value.valid)),
    remove: makeRemove(site),
  };
  return atomicWhenPreset(array, facet);
};
