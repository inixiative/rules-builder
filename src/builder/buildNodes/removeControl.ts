import { type RulePath, removeNode, setNode } from '../../core/tree';
import type { Ctx } from './context';

/** The root, an `if` and a `then` always hold a condition, so nothing can be taken out of them. */
const mustHoldCondition = (path: RulePath): boolean => {
  const slot = path[path.length - 1];
  return slot === undefined || slot === 'if' || slot === 'then';
};

/** Takes a rule out of its parent, or leaves a blank group where one must stand. */
export const makeRemove = (path: RulePath, ctx: Ctx) => (): void =>
  ctx.commit(
    mustHoldCondition(path) ? setNode(ctx.root, path, { all: [] }) : removeNode(ctx.root, path),
  );

/** A group is already what a removed rule leaves behind, so one that must stand has no remove. */
export const makeGroupRemove = (path: RulePath, ctx: Ctx): (() => void) | undefined =>
  mustHoldCondition(path) ? undefined : makeRemove(path, ctx);
