import type { Condition } from '@inixiative/json-rules';
import { type RulePath, setNode } from '../../core/tree';
import type { Ctx, Rec } from './context';
import type { Scope } from './scope';

/** One node to build: the rule, where it stands in the tree, and what its fields may name. */
export type NodeSite = {
  node: Condition;
  path: RulePath;
  depth: number;
  ctx: Ctx;
  scope: Scope;
};

/** Commits the tree with the node at this site replaced. */
export const replaceNode = ({ ctx, path }: NodeSite, next: Condition | Rec): void =>
  ctx.commit(setNode(ctx.root, path, next as Condition));
