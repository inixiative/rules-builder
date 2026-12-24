import type { FacetBlock } from '../../schema/decoration';
import { buildPlainGroup } from './buildPlainGroup';
import type { NodeSite } from './nodeSite';
import type { GroupNode } from './nodeTypes';

/** The rows group, which is what a user sees of the facet. Its hidden clauses still apply, so an
 *  empty `all` matches what they match; only an empty `any` is worth a warning. */
export const buildFacetRowsGroup = (site: NodeSite, { rows, rowsIndex }: FacetBlock): GroupNode => {
  const built = buildPlainGroup({ ...site, node: rows, path: [...site.path, rowsIndex] });
  return { ...built, warnWhenEmpty: built.warnWhenEmpty && built.operator.value === 'any' };
};
