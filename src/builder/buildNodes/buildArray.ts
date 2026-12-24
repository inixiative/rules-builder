import { type Facet, isPreset, matchFacet } from '../../schema/decoration';
import { isAggregateNode } from '../nodes';
import { aggregateControl } from './aggregateControl';
import { arrayFieldControl } from './arrayFieldControl';
import { arrayOperatorClass, arrayOperatorControl } from './arrayOperatorControl';
import { conditionSurface } from './conditionSurface';
import type { Rec } from './context';
import { elementScopesOf } from './elementScope';
import { facetModeControl } from './facetMode';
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

/** An aggregate is never a path facet: it has no `arrayOperator`, and a facet without a `where`
 *  would match it by its field alone. It can be a preset, which matches the whole rule. */
const arrayFacetOf = ({ node, scope }: NodeSite): Facet | undefined => {
  if (!scope.decoration) return undefined;
  const { facets } = scope.decoration;
  const decoration = isAggregateNode(node)
    ? { ...scope.decoration, facets: facets.filter(isPreset) }
    : scope.decoration;
  return matchFacet(scope.at, decoration, node);
};

export const buildArray = (site: NodeSite): ArrayNode => {
  const { node, path, depth, ctx, scope } = site;
  const rec = node as Rec;
  const facet = arrayFacetOf(site);
  const column = listColumnOf(site);
  const elements = elementScopesOf(site, column, facet);
  const list: AggregateList = { field: column.field, columns: elements?.plain.fields };

  const aggregate = isAggregateNode(node) ? aggregateControl(site, list) : undefined;
  const operatorClass = arrayOperatorClass(rec.arrayOperator as string | undefined);
  const readsElements = aggregate !== undefined || operatorClass !== 'presence';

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
      !aggregate && operatorClass === 'count'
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
