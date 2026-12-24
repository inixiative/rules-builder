import {
  type Condition,
  type RuleTarget,
  type ValidationIssue,
  validateRule,
  validateRuleInLens,
} from '@inixiative/json-rules';
import { stripMeta } from '../../core/decorate';
import { getNode, groupOperator, isIssuePathAtOrUnder, type RulePath } from '../../core/tree';
import type { Ctx } from './context';
import type { NodeSite } from './nodeSite';
import { enclose } from './scope';

export const targetsOf = (ctx: Ctx): RuleTarget[] =>
  ctx.surfaceOpts.targets?.length ? ctx.surfaceOpts.targets : ['check'];

/** json-rules' own refusals of a rule standing at a site, as the engine meets it, on each of the
 *  builder's targets. */
export const targetIssues = (
  { ctx, scope }: NodeSite,
  rule: Condition,
  positive = ctx.surfaceOpts.positive,
): ValidationIssue[] =>
  targetsOf(ctx).flatMap(
    (target) =>
      validateRule(stripMeta(enclose(scope, rule)), {
        target,
        ...ctx.schema,
        ...(positive ? { positive } : {}),
        ...(positive && ctx.surfaceOpts.rowKey ? { rowKey: ctx.surfaceOpts.rowKey } : {}),
      }).errors,
  );

const passesLens = ({ node, ctx, scope }: NodeSite): boolean =>
  validateRuleInLens(enclose(scope, node), ctx.view.lens).ok;

/** The path json-rules reports a node's issues at: `$`, then `.all[i]` / `.any[i]` through groups
 *  and the key through an implication or an array rule's sub-condition. */
const issuePathOf = (root: Condition, path: RulePath): string =>
  path.reduce<string>((at, segment, depth) => {
    if (typeof segment !== 'number') return `${at}.${segment}`;
    const parent = getNode(root, path.slice(0, depth));
    return `${at}.${(parent !== undefined && groupOperator(parent)) || 'all'}[${segment}]`;
  }, '$');

/** A leaf's refusals: on each target alone, and under `positive` the whole rule's at its path. */
const leafIssues = (site: NodeSite): ValidationIssue[] => {
  const { node, path, ctx } = site;
  if (ctx.positiveIssues === undefined) return targetIssues(site, node);
  const at = issuePathOf(ctx.root, path);
  return [
    ...targetIssues(site, node, false),
    ...ctx.positiveIssues.filter((issue) => isIssuePathAtOrUnder(issue.path, at)),
  ];
};

/** Whether the lens admits the rule at a site and every target runs it. */
export const isRuleValid = (site: NodeSite): boolean =>
  passesLens(site) && targetIssues(site, site.node).length === 0;

export const isLeafValid = (site: NodeSite): boolean =>
  passesLens(site) && leafIssues(site).length === 0;
