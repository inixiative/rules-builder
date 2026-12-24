import { matchFacet } from '../../schema/decoration';
import { labelledOptions } from '../labelledOptions';
import { defaultRule } from '../nodes';
import { enclosingScopes } from './fieldOptions';
import { hoistBadge } from './hoistBadge';
import { isLeafValid } from './issues';
import { leafColumnOf } from './leafColumn';
import { leafFieldControl } from './leafFieldControl';
import { leafOperatorControl } from './leafOperatorControl';
import { leafValueControl } from './leafValueControl';
import { nodeId } from './nodeId';
import { type NodeSite, replaceNode } from './nodeSite';
import type { LeafNode } from './nodeTypes';
import { asPreset } from './preset';
import { makeRemove } from './removeControl';

export const buildLeaf = (site: NodeSite): LeafNode => {
  const { node, path, depth, ctx, scope } = site;
  const place = {
    kind: 'leaf',
    id: nodeId(site),
    path,
    depth,
    setLeafKind: (kind) => replaceNode(site, kind === 'boolean' ? true : defaultRule(scope.fields)),
    remove: makeRemove(site),
  } satisfies Partial<LeafNode>;

  if (typeof node === 'boolean')
    return {
      ...place,
      leafKind: 'boolean',
      literal: {
        value: node,
        set: (value) => replaceNode(site, value),
        options: labelledOptions(ctx.controlLabels, 'literal'),
      },
      valid: true,
    };

  const column = leafColumnOf(site);
  const facet = scope.decoration && matchFacet(scope.at, scope.decoration, node);
  const value = leafValueControl(site, column);
  const leaf: LeafNode = {
    ...place,
    leafKind: 'field',
    field: leafFieldControl(site, column),
    operator: leafOperatorControl(site, column),
    value,
    hoist: hoistBadge(facet, scope.fields, column.name ?? '', column.declared),
    scopes: enclosingScopes(scope, ctx),
    // The lens knows no fetched options, so the value's own set is asked beside it.
    valid: value.valid && isLeafValid(site),
  };
  return asPreset(leaf, facet);
};
