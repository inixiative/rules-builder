import {
  type Condition,
  type RuleTarget,
  type ValidationIssue,
  validateRule,
  validateRuleInLens,
} from '@inixiative/json-rules';
import { stripMeta } from '../../core/decorate';
import { getNode, groupOperator, isIssuePathAtOrUnder, type RulePath } from '../../core/tree';
import { ruleContextOf } from '../../schema/surface';
import type { Ctx } from './context';
import { enclosedPath, encloseInArrayRules, encloseInLists } from './encloseInArrayRules';
import type { NodeSite } from './nodeSite';

export const targetsOf = (ctx: Ctx): RuleTarget[] =>
  ctx.surfaceOpts.targets?.length ? ctx.surfaceOpts.targets : ['check'];

/** json-rules' own issues with a rule standing at a site, as the engine meets it, on each of the
 *  builder's targets. */
export const targetIssues = (
  { ctx, scope }: NodeSite,
  rule: Condition,
  positive = ctx.surfaceOpts.positive,
): ValidationIssue[] =>
  targetsOf(ctx).flatMap((target) =>
    validateRule(stripMeta(encloseInArrayRules(scope, rule)), {
      target,
      ...ruleContextOf(scope.at.view.lens, { ...ctx.surfaceOpts, positive }),
    }).errors.filter((issue) => isIssuePathAtOrUnder(issue.path, enclosedPath(scope))),
  );

/** The lens's issues with a rule standing at a site. */
export const lensIssues = ({ scope }: NodeSite, rule: Condition): ValidationIssue[] =>
  validateRuleInLens(encloseInLists(scope, rule), scope.at.view.lens).errors;

/** The path json-rules reports a node's issues at: `$`, then `.all[i]` / `.any[i]` through groups
 *  and the key through an implication or an array rule's sub-condition. */
const nodeIssuePathOf = (root: Condition, path: RulePath): string =>
  path.reduce<string>((at, segment, depth) => {
    if (typeof segment !== 'number') return `${at}.${segment}`;
    const group = getNode(root, path.slice(0, depth)) as Condition;
    return `${at}.${groupOperator(group)}[${segment}]`;
  }, '$');

/** A leaf's issues: on each target alone, and under `positive` the whole rule's at its path. */
const leafIssues = (site: NodeSite): ValidationIssue[] => {
  const { node, path, ctx } = site;
  if (ctx.positiveIssues === undefined) return targetIssues(site, node);
  const at = nodeIssuePathOf(ctx.root, path);
  return [
    ...targetIssues(site, node, false),
    ...ctx.positiveIssues.filter((issue) => isIssuePathAtOrUnder(issue.path, at)),
  ];
};

/** Whether the lens admits the rule at a site and every target runs it. */
export const isRuleValid = (site: NodeSite): boolean =>
  lensIssues(site, site.node).length === 0 && targetIssues(site, site.node).length === 0;

export const isLeafValid = (site: NodeSite): boolean =>
  lensIssues(site, site.node).length === 0 && leafIssues(site).length === 0;
