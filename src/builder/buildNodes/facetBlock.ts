import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import {
  blockOf,
  type Facet,
  facetParts,
  leadingIdentityCount,
  leadingWhereCount,
} from '../../schema/decoration';
import type { ViewAt } from '../../schema/surface';
import { isGroupNode } from '../nodes';
import { buildPlainGroup } from './buildPlainGroup';
import type { NodeSite } from './nodeSite';
import type { GroupNode } from './nodeTypes';

/** A facet's rule in its canonical shape: the clauses that make it the facet (its fixed `where`,
 *  then the picked selectors), followed by one group holding the user's rows. */
export type FacetBlock = {
  selectorClauses: { field: string; clause: Condition; index: number }[];
  rows: Condition;
  rowsIndex: number;
};

/** `undefined` for any other shape. That one is built whole, so nothing in it is hidden, and a
 *  toggle that breaks the facet shows that it does. */
export const facetBlockOf = (at: ViewAt, facet: Facet, node: Condition): FacetBlock | undefined => {
  const clauses = groupChildren(blockOf(node)) ?? [];
  const rowsIndex = leadingIdentityCount(at, facet, node);
  const rows = clauses[rowsIndex];
  if (rowsIndex === 0 || clauses.length !== rowsIndex + 1 || !isGroupNode(rows)) return undefined;
  const whereCount = leadingWhereCount(facet, node);
  const { picks } = facetParts(facet, clauses, { endsInRow: true });
  const selectorClauses = picks.map((pick, i) => ({ ...pick, index: whereCount + i }));
  return { rows, rowsIndex, selectorClauses };
};

/** The rows group, which is what a user sees of the facet. Its hidden clauses still apply, so an
 *  empty `all` matches what they match; only an empty `any` is worth a warning. */
export const buildFacetRowsGroup = (site: NodeSite, { rows, rowsIndex }: FacetBlock): GroupNode => {
  const built = buildPlainGroup({ ...site, node: rows, path: [...site.path, rowsIndex] });
  return { ...built, warnWhenEmpty: built.warnWhenEmpty && built.operator.value === 'any' };
};
