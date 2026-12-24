import { isAggregateNode, isArrayNode, isGroupNode, isIfNode } from '../../core/nodes';
import { buildArray } from './buildArray';
import { buildGroup } from './buildGroup';
import { buildIf } from './buildIf';
import { buildLeaf } from './buildLeaf';
import type { NodeSite } from './nodeSite';
import type { BuilderNode } from './nodeTypes';

export const buildNode = (site: NodeSite): BuilderNode => {
  if (isGroupNode(site.node)) return buildGroup(site);
  if (isIfNode(site.node)) return buildIf(site);
  if (isArrayNode(site.node) || isAggregateNode(site.node)) return buildArray(site);
  return buildLeaf(site);
};
