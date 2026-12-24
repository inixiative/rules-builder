import { facetBranchScope, selectorsApply } from '../../schema/decoration';
import { facetBlockOf, facetRows } from './facetBlock';
import { facetModeControl } from './facetMode';
import { facetOf } from './facetOf';
import { hoistBadge } from './hoistBadge';
import type { NodeSite } from './nodeSite';
import type { GroupNode } from './nodeTypes';
import { plainGroup } from './plainGroup';
import { asPreset } from './preset';
import { makeGroupRemove } from './removeControl';
import { rootLabel } from './scope';
import { selectorSurface } from './selectorSurface';

export const buildGroup = (site: NodeSite): GroupNode => {
  const { node, path, ctx, scope } = site;
  const isRoot = path.length === 0;
  // A branch, a to-one relation shown as a scoped group, is always a nested one: at the root it
  // would swap the whole picker to the branch's fields.
  const facet = facetOf(site, isRoot);
  const branch = facet && facetBranchScope(scope.at, facet, ctx.surfaceOpts);
  const inside: NodeSite = branch
    ? { ...site, scope: { ...scope, fields: branch.fields, decoration: undefined } }
    : site;
  const block = facet && branch && facetBlockOf(scope.at, facet, node);
  const hasSelectors = facet && branch && selectorsApply(scope.at, facet);
  const hoist = hoistBadge(facet, scope.fields, branch?.prefix ?? '');

  const group: GroupNode = {
    ...(block ? facetRows(inside, block) : plainGroup(inside)),
    label: hoist?.label ?? (isRoot ? rootLabel(scope, ctx) : undefined),
    hoist,
    facetMode: facetModeControl(site, facet),
    ...(hasSelectors && selectorSurface(inside, facet, block)),
    remove: makeGroupRemove(site),
  };
  return asPreset(group, facet);
};
