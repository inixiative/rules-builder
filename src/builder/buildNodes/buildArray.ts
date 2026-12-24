import { isAggregateNode } from '../nodes';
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
import { enclosingScopeOptions } from './fieldOptions';
import { hoistBadge } from './hoistBadge';
import { isRuleValid } from './issues';
import { listFieldOf } from './listField';
import { makeRemove } from './makeRemove';
import { nodeId } from './nodeId';
import { commitNode, type NodeSite } from './nodeSite';
import type { ArrayNode } from './nodeTypes';

export const buildArray = (site: NodeSite): ArrayNode => {
  const { node, path, depth, ctx, scope } = site;
  const rec = node as Rec;
  // A path facet without a `where` would match an aggregate by its field alone.
  const facet = facetOf(site, isAggregateNode(node));
  const listField = listFieldOf(site);
  const elements = elementScopesOf(site, listField, facet);
  const list: AggregateList = { field: listField.field, elements: elements?.plain };

  const aggregate = isAggregateNode(node) ? aggregateControl(site, list) : undefined;
  const shape = arrayShapeOf(rec.arrayOperator as string | undefined);
  const readsElements = aggregate !== undefined || shape !== 'none';

  const array: ArrayNode = {
    kind: 'array',
    id: nodeId(site),
    path,
    depth,
    relation: listField.relation,
    field: arrayFieldControl(site, listField, list),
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
    scopes: enclosingScopeOptions(scope, ctx),
    valid: isRuleValid(site) && (!aggregate || (aggregate.field.valid && aggregate.value.valid)),
    remove: makeRemove(site),
  };
  return atomicWhenPreset(array, facet);
};
