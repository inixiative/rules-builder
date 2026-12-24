import { labelledOptions } from '../labelledOptions';
import { atomicWhenPreset } from './atomicWhenPreset';
import { defaultRuleAt } from './defaultRuleAt';
import { facetOf } from './facetOf';
import { fieldChoices } from './fieldOptions';
import { hoistBadge } from './hoistBadge';
import { isRuleValid } from './issues';
import { leafColumnOf } from './leafColumn';
import { leafFieldControl } from './leafFieldControl';
import { leafOperatorControl } from './leafOperatorControl';
import { leafValueControl } from './leafValueControl';
import { makeRemove } from './makeRemove';
import { nodeId } from './nodeId';
import { commitNode, type NodeSite } from './nodeSite';
import type { LeafNode } from './nodeTypes';

export const buildLeaf = (site: NodeSite): LeafNode => {
  const { node, path, depth, ctx, scope } = site;
  const place = {
    kind: 'leaf',
    id: nodeId(site),
    path,
    depth,
    setLeafKind: (kind) => commitNode(site, kind === 'boolean' ? true : defaultRuleAt(site)),
    remove: makeRemove(site),
  } satisfies Partial<LeafNode>;

  if (typeof node === 'boolean')
    return {
      ...place,
      leafKind: 'boolean',
      literal: {
        value: node,
        set: (value) => commitNode(site, value),
        options: labelledOptions(ctx.controlLabels, 'literal'),
      },
      valid: true,
    };

  const column = leafColumnOf(site);
  const facet = facetOf(site);
  const value = leafValueControl(site, column);
  const { options, scopes } = fieldChoices(site, column.name);
  const leaf: LeafNode = {
    ...place,
    leafKind: 'field',
    field: leafFieldControl(site, column, options),
    operator: leafOperatorControl(site, column),
    value,
    hoist: hoistBadge(facet, scope.fields, column.name ?? '', column.declaredField),
    scopes,
    // The lens knows no fetched options, so the value's own set is asked beside it.
    valid: value.valid && isRuleValid(site),
  };
  return atomicWhenPreset(leaf, facet);
};
