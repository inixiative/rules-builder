import { facetBranchScope, selectorsApply } from '../../schema/decoration';
import { atomicWhenPreset } from './atomicWhenPreset';
import { buildPlainGroup } from './buildPlainGroup';
import { buildFacetRowsGroup, facetBlockOf } from './facetBlock';
import { facetModeControl } from './facetModeControl';
import { facetOf } from './facetOf';
import { facetSelectorControls } from './facetSelectorControls';
import { hoistBadge } from './hoistBadge';
import { makeGroupRemove } from './makeRemove';
import type { NodeSite } from './nodeSite';
import type { GroupNode } from './nodeTypes';
import { modelLabel } from './scope';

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
    ...(block ? buildFacetRowsGroup(inside, block) : buildPlainGroup(inside)),
    label: hoist?.label ?? (isRoot ? modelLabel(scope, ctx) : undefined),
    hoist,
    facetMode: facetModeControl(site, facet),
    ...(hasSelectors && facetSelectorControls(inside, facet, block)),
    remove: makeGroupRemove(site),
  };
  return atomicWhenPreset(group, facet);
};
