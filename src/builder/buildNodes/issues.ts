import {
  type Condition,
  type RuleTarget,
  type ValidationIssue,
  validateRule,
} from '@inixiative/json-rules';
import { stripMeta } from '../../core/decorate';
import { getNode, groupOperator, isIssuePathAtOrUnder, type RulePath } from '../../core/tree';
import type { Ctx } from './context';
import { enclose, type Scope } from './scope';

export const targetsOf = (ctx: Ctx): RuleTarget[] =>
  ctx.surfaceOpts.targets?.length ? ctx.surfaceOpts.targets : ['check'];

/** json-rules' own refusals of a node, as the engine meets it, on each of the builder's targets. */
export const targetIssues = (
  scope: Scope,
  node: Condition,
  ctx: Ctx,
  positive = ctx.surfaceOpts.positive,
): ValidationIssue[] =>
  targetsOf(ctx).flatMap(
    (target) =>
      validateRule(stripMeta(enclose(scope, node)), {
        target,
        ...ctx.schema,
        ...(positive ? { positive } : {}),
        ...(positive && ctx.surfaceOpts.rowKey ? { rowKey: ctx.surfaceOpts.rowKey } : {}),
      }).errors,
  );

// The path json-rules reports a node's issues at: `$`, then `.all[i]` / `.any[i]` through groups
// and the key through an implication or an array rule's sub-condition.
export const issuePathOf = (root: Condition, path: RulePath): string => {
  let at = '$';
  for (let d = 0; d < path.length; d++) {
    const segment = path[d];
    if (typeof segment !== 'number') {
      at += `.${segment}`;
      continue;
    }
    const parent = getNode(root, path.slice(0, d));
    at += `.${parent !== undefined ? (groupOperator(parent) ?? 'all') : 'all'}[${segment}]`;
  }
  return at;
};

/** A leaf's refusals: on each target alone, and under `positive` the whole rule's at its path. */
export const leafIssues = (
  scope: Scope,
  node: Condition,
  path: RulePath,
  ctx: Ctx,
): ValidationIssue[] => {
  if (ctx.positiveIssues === undefined) return targetIssues(scope, node, ctx);
  const at = issuePathOf(ctx.root, path);
  return [
    ...targetIssues(scope, node, ctx, false),
    ...ctx.positiveIssues.filter((issue) => isIssuePathAtOrUnder(issue.path, at)),
  ];
};
