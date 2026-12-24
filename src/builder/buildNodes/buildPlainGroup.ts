import { switchGroupOperator } from '../../core/decorate';
import { addRule, groupChildren, groupOperator } from '../../core/tree';
import { labelledOptions } from '../labelledOptions';
import { defaultRule } from '../nodes';
import { buildNode } from './buildNode';
import { nodeId } from './nodeId';
import { commitNode, type NodeSite } from './nodeSite';
import type { GroupNode } from './nodeTypes';

/** An `all` or `any` over its children, with nothing a facet or a preset would add. */
export const buildPlainGroup = (site: NodeSite): GroupNode => {
  const { node, path, depth, ctx, scope } = site;
  const children = groupChildren(node) ?? [];
  return {
    kind: 'group',
    id: nodeId(site),
    path,
    depth,
    operator: {
      value: groupOperator(node) ?? 'all',
      set: (operator) => commitNode(site, switchGroupOperator(node, operator)),
      options: labelledOptions(ctx.controlLabels, 'groupOperator'),
    },
    children: children.map((child, i) =>
      buildNode({ ...site, node: child, path: [...path, i], depth: depth + 1 }),
    ),
    warnWhenEmpty: children.length === 0,
    addRule: () => ctx.commit(addRule(ctx.root, path, defaultRule(scope.fields))),
    addGroup: () => ctx.commit(addRule(ctx.root, path, { all: [] })),
    canAddGroup: depth < ctx.maxDepth,
  };
};
