import type { Condition } from '@inixiative/json-rules';
import { type Facet, writeSelectorClause } from '../../schema/decoration';
import { buildNode } from './buildNode';
import type { FacetBlock } from './facetBlock';
import type { NodeSite } from './nodeSite';
import type { BuilderNode } from './nodeTypes';

type SetSelectorClause = (field: string, value: unknown) => void;

/** What a renderer's selector dropdowns write through. A field the facet does not declare as a
 *  selector writes nothing. */
export const makeSetSelectorClause =
  (facet: Facet, block: Condition, write: (next: Condition) => void): SetSelectorClause =>
  (field, value) => {
    if (!facet.selectors?.some((selector) => selector.field === field)) return;
    const written = writeSelectorClause(facet, block, field, value);
    if (written !== block) write(written);
  };

/** The picked selectors as nodes of their own, so dropdowns edit them and the rows' toggle cannot
 *  reach them. Removing one is clearing its dropdown. */
export const selectorClauseNodes = (
  site: NodeSite,
  { selectorClauses }: FacetBlock,
  setSelectorClause: SetSelectorClause,
): BuilderNode[] | undefined => {
  if (!selectorClauses.length) return undefined;
  return selectorClauses.map(({ field, clause, at }) => ({
    ...buildNode({ ...site, node: clause, path: [...site.path, at] }),
    remove: () => setSelectorClause(field, null),
  }));
};
