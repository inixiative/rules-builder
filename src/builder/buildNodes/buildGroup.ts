import {
  type Facet,
  facetBranchScope,
  isPreset,
  matchFacet,
  selectorsApply,
} from '../../schema/decoration';
import { facetBlockOf, facetRows } from './facetBlock';
import { facetModeControl } from './facetMode';
import { hoistBadge } from './hoistBadge';
import { type NodeSite, replaceNode } from './nodeSite';
import type { GroupNode } from './nodeTypes';
import { plainGroup } from './plainGroup';
import { asPreset } from './preset';
import { makeGroupRemove } from './removeControl';
import { rootLabel } from './scope';
import { makeSetSelectorClause, selectorClauseNodes } from './selectorClauses';

/** A preset governs a group anywhere. A branch, a to-one relation shown as a scoped group, is
 *  always a nested one: at the root it would swap the whole picker to the branch's fields. */
const groupFacetOf = ({ node, path, scope }: NodeSite): Facet | undefined => {
  const facet = scope.decoration && matchFacet(scope.at, scope.decoration, node);
  return facet && (isPreset(facet) || path.length > 0) ? facet : undefined;
};

export const buildGroup = (site: NodeSite): GroupNode => {
  const { node, path, ctx, scope } = site;
  const facet = groupFacetOf(site);
  const branch = facet && facetBranchScope(scope.at, facet, ctx.surfaceOpts);
  const inside: NodeSite = branch
    ? { ...site, scope: { ...scope, fields: branch.fields, decoration: undefined } }
    : site;

  const selectorFacet = facet && branch && selectorsApply(scope.at, facet) ? facet : undefined;
  const setSelectorClause =
    selectorFacet && makeSetSelectorClause(selectorFacet, node, (next) => replaceNode(site, next));

  const hoist = hoistBadge(facet, scope.fields, branch?.prefix ?? '');
  const chrome = {
    label: hoist?.label ?? (path.length === 0 ? rootLabel(scope, ctx) : undefined),
    hoist,
    facetMode: facetModeControl(site, facet),
    selectors: selectorFacet?.selectors,
    setSelectorClause,
    remove: makeGroupRemove(site),
  };

  const block = facet && branch && facetBlockOf(scope.at, facet, node);
  if (!block) return asPreset({ ...plainGroup(inside), ...chrome }, facet);
  return {
    ...facetRows(inside, block),
    ...chrome,
    selectorClauses: setSelectorClause && selectorClauseNodes(inside, block, setSelectorClause),
  };
};
