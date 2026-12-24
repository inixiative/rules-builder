import type { Condition } from '@inixiative/json-rules';
import type { RulePath } from '../../core/tree';
import { isAggregateNode, isArrayNode, isGroupNode, isIfNode } from '../nodes';
import { buildArray } from './buildArray';
import { buildGroup } from './buildGroup';
import { buildIf } from './buildIf';
import { buildLeaf } from './buildLeaf';
import type { Ctx } from './context';
import type { BuilderNode } from './nodeTypes';
import type { Scope } from './scope';

export const buildNode = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): BuilderNode =>
  isGroupNode(node)
    ? buildGroup(node, path, depth, ctx, scope)
    : isIfNode(node)
      ? buildIf(node, path, depth, ctx, scope)
      : isArrayNode(node) || isAggregateNode(node)
        ? buildArray(node, path, depth, ctx, scope)
        : buildLeaf(node, path, depth, ctx, scope);
