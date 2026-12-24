import { isAggregateNode } from '../nodes';
import { aggregateControl } from './aggregateControl';
import { arrayFieldControl } from './arrayFieldControl';
import { arrayOperatorControl, arrayShapeOf } from './arrayOperatorControl';
import { conditionSurface } from './conditionSurface';
import type { Rec } from './context';
import { elementScopesOf } from './elementScope';
import { facetModeControl } from './facetMode';
import { facetOf } from './facetOf';
import { enclosingScopes } from './fieldOptions';
import { hoistBadge } from './hoistBadge';
import { isRuleValid } from './issues';
import { listColumnOf } from './listColumn';
import { nodeId } from './nodeId';
import { type NodeSite, replaceNode } from './nodeSite';
import type { ArrayNode } from './nodeTypes';
import { asPreset } from './preset';
import type { AggregateList } from './readAggregate';
import { makeRemove } from './removeControl';
import { windowSurface } from './windowSurface';

export const buildArray = (site: NodeSite): ArrayNode => {
  const { node, path, depth, ctx, scope } = site;
  const rec = node as Rec;
  // A path facet without a `where` would match an aggregate by its field alone.
  const facet = facetOf(site, isAggregateNode(node));
  const column = listColumnOf(site);
  const elements = elementScopesOf(site, column, facet);
  const list: AggregateList = {
    field: column.field,
    columns: elements?.plain.fields,
    at: elements?.plain.at,
  };

  const aggregate = isAggregateNode(node) ? aggregateControl(site, list) : undefined;
  const shape = arrayShapeOf(rec.arrayOperator as string | undefined);
  const readsElements = aggregate !== undefined || shape !== 'none';

  const array: ArrayNode = {
    kind: 'array',
    id: nodeId(site),
    path,
    depth,
    relation: column.relation,
    field: arrayFieldControl(site, column, list),
    hoist: hoistBadge(facet, scope.fields, column.name ?? ''),
    facetMode: facetModeControl(site, facet),
    arrayOperator: aggregate ? undefined : arrayOperatorControl(site, column, facet !== undefined),
    aggregate,
    count:
      shape === 'count'
        ? {
            value: rec.count as number | undefined,
            set: (count) => replaceNode(site, { ...rec, count }),
          }
        : undefined,
    ...(elements &&
      readsElements &&
      conditionSurface(site, aggregate ? elements.plain : elements.faceted, facet)),
    ...(elements && windowSurface(site, elements.plain, list)),
    scopes: enclosingScopes(scope, ctx),
    // An aggregate also needs a column its mode reads.
    valid: isRuleValid(site) && (aggregate?.field.valid ?? true),
    remove: makeRemove(site),
  };
  return asPreset(array, facet);
};
