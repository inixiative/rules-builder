import { type Facet, writeSelectorClause } from '../../schema/decoration';
import { buildNode } from './buildNode';
import type { FacetBlock } from './facetBlock';
import { type NodeSite, replaceNode } from './nodeSite';
import type { GroupNode } from './nodeTypes';

/** A facet's selectors over the group holding their clauses: what a renderer's dropdowns write
 *  through, and the picked ones as nodes of their own, so the rows' toggle cannot reach them. A
 *  field the facet does not declare as a selector writes nothing. */
export const selectorSurface = (
  site: NodeSite,
  facet: Facet,
  block: FacetBlock | undefined,
): Pick<GroupNode, 'selectors' | 'setSelectorClause' | 'selectorClauses'> => {
  const setSelectorClause = (field: string, value: unknown): void => {
    if (!facet.selectors?.some((selector) => selector.field === field)) return;
    const written = writeSelectorClause(facet, site.node, field, value);
    if (written !== site.node) replaceNode(site, written);
  };
  const picked = block?.selectorClauses.map(({ field, clause, at }) => ({
    ...buildNode({ ...site, node: clause, path: [...site.path, at] }),
    remove: () => setSelectorClause(field, null),
  }));
  return {
    selectors: facet.selectors,
    setSelectorClause,
    selectorClauses: picked?.length ? picked : undefined,
  };
};
