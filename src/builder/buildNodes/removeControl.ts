import { type RulePath, removeNode } from '../../core/tree';
import { type NodeSite, replaceNode } from './nodeSite';

/** The root, an `if` and a `then` always hold a condition, so nothing can be taken out of them. */
const mustHoldCondition = (path: RulePath): boolean => {
  const slot = path[path.length - 1];
  return slot === undefined || slot === 'if' || slot === 'then';
};

/** Takes a rule out of its parent, or leaves a blank group where one must stand. */
export const makeRemove = (site: NodeSite) => (): void =>
  mustHoldCondition(site.path)
    ? replaceNode(site, { all: [] })
    : site.ctx.commit(removeNode(site.ctx.root, site.path));

/** A group is already what a removed rule leaves behind, so one that must stand has no remove. */
export const makeGroupRemove = (site: NodeSite): (() => void) | undefined =>
  mustHoldCondition(site.path) ? undefined : makeRemove(site);
