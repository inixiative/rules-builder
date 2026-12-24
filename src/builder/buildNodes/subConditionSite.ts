import type { Condition } from '@inixiative/json-rules';
import { isRedundantOptionalSubCondition } from '../../core/decorate';
import { asGroupRoot } from '../../core/tree';
import type { Rec } from './context';
import { commitNode, type NodeSite } from './nodeSite';
import type { EnclosingArrayRule, Scope } from './scope';
import { withKey } from './withKey';

/** An array rule's `condition` or `filter` as a tree of its own: built over its own root, and
 *  written back whole under its key. */
export const subConditionSite = (
  site: NodeSite,
  key: EnclosingArrayRule['key'],
  scope: Scope,
): NodeSite => {
  const rec = site.node as Rec;
  const root = asGroupRoot((rec[key] as Condition | undefined) ?? undefined);
  return {
    node: root,
    path: [],
    depth: site.depth + 1,
    scope: { ...scope, enclosingArrayRule: { rule: rec, key } },
    ctx: {
      ...site.ctx,
      root,
      positiveIssues: undefined,
      commit: (next) =>
        commitNode(
          site,
          withKey(rec, key, isRedundantOptionalSubCondition(rec, key, next) ? undefined : next),
        ),
    },
  };
};
