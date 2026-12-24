import type { Condition } from '@inixiative/json-rules';
import { switchGroupOperator } from '../../core/decorate';
import {
  addRule,
  groupChildren,
  groupOperator,
  type RulePath,
  removeNode,
  setNode,
} from '../../core/tree';
import {
  facetBranchScope,
  isPreset,
  leadingIdentityCount,
  leadingWhereCount,
  matchFacet,
  selectorsApply,
  writeSelectorClause,
} from '../../schema/decoration';
import { labelledOptions } from '../labelledOptions';
import { defaultRule, isGroupNode } from '../nodes';
import { buildNode } from './buildNode';
import type { Ctx, Rec } from './context';
import { facetModeControl } from './facetMode';
import { hoistBadge } from './hoistBadge';
import { facetWarnWhenEmpty, nodeId } from './nodeParts';
import type { GroupNode } from './nodeTypes';
import { presetVariables } from './presetVariables';
import { rootLabel, type Scope } from './scope';

export const buildGroup = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): GroupNode => {
  const matched = scope.decoration ? matchFacet(scope.at, scope.decoration, node) : undefined;
  const preset = matched !== undefined && isPreset(matched);
  // A branch is a to-one relation surfaced as a scoped group, and always a *nested*
  // group — gating on `path.length` stops the whereless prefix heuristic from
  // capturing the root (and swapping its picker to the branch scope). A preset,
  // by contrast, is recognized anywhere including the root.
  const branchFacet = matched && !preset && path.length > 0 ? matched : undefined;
  const branch = branchFacet && facetBranchScope(scope.at, branchFacet, ctx.surfaceOpts);
  const groupScope: Scope = branch
    ? {
        at: scope.at,
        fields: branch.fields,
        ancestors: scope.ancestors,
        via: scope.via,
      }
    : scope;
  // The facet actually applied to this group: a preset (anywhere) or a branch (nested).
  const groupFacet = preset ? matched : branchFacet;
  const groupHoist = hoistBadge(groupFacet, scope.fields, branch?.prefix ?? '');

  // The root/anchor group can be retagged via `labels.models`; a facet shows its name.
  const groupLabel = groupHoist?.label ?? (path.length === 0 ? rootLabel(scope, ctx) : undefined);

  // Canonical branch shape (identity leading + one trailing user-rows group): the
  // rows group IS the facet's surface — built at its real path with the facet's
  // chrome; the identity is not part of the view, and removing the facet removes
  // the whole unit. Any other matched shape renders raw under the badge: nothing
  // hidden, so a toggle honestly changes what the user sees — and breaks the
  // bind — instead of silently absorbing a hidden clause.
  const identityLead =
    branchFacet && branch ? leadingIdentityCount(scope.at, branchFacet, node) : 0;
  const kids = groupChildren(node) ?? [];
  const rowsTail = kids[identityLead];
  // Branch identity is conjoined at the top of the group itself, so the selector
  // write seam targets the group directly.
  const selectorGroupFacet =
    branchFacet?.selectors?.length && branch && selectorsApply(scope.at, branchFacet)
      ? branchFacet
      : undefined;
  const setGroupSelectorClause = selectorGroupFacet
    ? (selectorField: string, value: unknown | null) => {
        if (!selectorGroupFacet.selectors?.some((s) => s.field === selectorField)) return;
        ctx.commit(
          setNode(
            ctx.root,
            path,
            writeSelectorClause(selectorGroupFacet, node, selectorField, value),
          ),
        );
      }
    : undefined;
  if (identityLead > 0 && kids.length === identityLead + 1 && rowsTail && isGroupNode(rowsTail)) {
    // Selector clauses get real builder nodes even though they sit outside the
    // rows surface (see the collection collapse in buildArray) — dropdowns read
    // and write through them while the toggle can only re-key the rows group.
    // Their remove routes through the write seam so both removal gestures land
    // on the same shape.
    const whereLead = branchFacet ? leadingWhereCount(branchFacet, node) : 0;
    const inner = buildGroup(rowsTail, [...path, identityLead], depth, ctx, groupScope);
    return {
      ...inner,
      warnWhenEmpty: facetWarnWhenEmpty(inner),
      label: groupLabel ?? inner.label,
      hoist: groupHoist,
      selectors: selectorGroupFacet?.selectors,
      selectorClauses:
        selectorGroupFacet && identityLead > whereLead
          ? kids.slice(whereLead, identityLead).map((clause, i) => {
              const built = buildNode(clause, [...path, whereLead + i], depth, ctx, groupScope);
              const clauseField =
                (clause as { field?: string }).field ??
                (groupChildren(clause)?.[0] as { field?: string } | undefined)?.field;
              return clauseField
                ? { ...built, remove: () => setGroupSelectorClause?.(clauseField, null) }
                : built;
            })
          : undefined,
      setSelectorClause: setGroupSelectorClause,
      atomic: undefined,
      facetMode: facetModeControl(groupFacet, node as Rec, path, ctx),
      remove: path.length ? () => ctx.commit(removeNode(ctx.root, path)) : undefined,
    };
  }

  const built: GroupNode = {
    kind: 'group',
    id: nodeId(node, path),
    path,
    depth,
    label: groupLabel,
    operator: {
      value: groupOperator(node) ?? 'all',
      set: (op) => ctx.commit(setNode(ctx.root, path, switchGroupOperator(node, op))),
      options: labelledOptions(ctx.controlLabels, 'groupOperator'),
    },
    children: kids.map((child, i) => buildNode(child, [...path, i], depth + 1, ctx, groupScope)),
    warnWhenEmpty: kids.length === 0,
    addRule: () => ctx.commit(addRule(ctx.root, path, defaultRule(groupScope.fields))),
    addGroup: () => ctx.commit(addRule(ctx.root, path, { all: [] })),
    canAddGroup: depth < ctx.maxDepth,
    hoist: groupHoist,
    atomic: preset ? true : undefined,
    facetMode: facetModeControl(groupFacet, node as Rec, path, ctx),
    selectors: selectorGroupFacet?.selectors,
    setSelectorClause: setGroupSelectorClause,
    remove: path.length ? () => ctx.commit(removeNode(ctx.root, path)) : undefined,
  };
  return preset && matched ? { ...built, variables: presetVariables(matched, built) } : built;
};
