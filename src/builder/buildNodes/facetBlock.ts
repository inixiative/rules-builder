import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import {
  type Facet,
  leadingIdentityCount,
  leadingWhereCount,
  selectorClauseField,
} from '../../schema/decoration';
import type { ViewAt } from '../../schema/surface';
import { isGroupNode } from '../nodes';
import { buildGroup } from './buildGroup';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import type { GroupNode } from './nodeTypes';

/** A facet's rule in its canonical shape: the clauses that make it the facet (its fixed `where`,
 *  then the picked selectors), followed by one group holding the user's rows. */
export type FacetBlock = {
  selectorClauses: { field: string; clause: Condition; at: number }[];
  rows: Condition;
  rowsAt: number;
};

/** `undefined` for any other shape. That one is built whole, so nothing in it is hidden, and a
 *  toggle that breaks the facet shows that it does. */
export const facetBlockOf = (at: ViewAt, facet: Facet, node: Condition): FacetBlock | undefined => {
  const block = ((node as Rec).condition as Condition | undefined) ?? node;
  const conditions = groupChildren(block) ?? [];
  const rowsAt = leadingIdentityCount(at, facet, node);
  const rows = conditions[rowsAt];
  if (rowsAt === 0 || conditions.length !== rowsAt + 1 || !isGroupNode(rows)) return undefined;
  const selectorsAt = leadingWhereCount(facet, node);
  return {
    rows,
    rowsAt,
    selectorClauses: conditions.slice(selectorsAt, rowsAt).map((clause, i) => ({
      field: selectorClauseField(facet, clause) as string,
      clause,
      at: selectorsAt + i,
    })),
  };
};

/** The rows group, which is what a user sees of the facet. Its hidden clauses still apply, so an
 *  empty `all` matches what they match; only an empty `any` is worth a warning. */
export const facetRows = (site: NodeSite, { rows, rowsAt }: FacetBlock): GroupNode => {
  const built = buildGroup({ ...site, node: rows, path: [...site.path, rowsAt] });
  return {
    ...built,
    warnWhenEmpty: built.warnWhenEmpty && built.operator.value === 'any',
    remove: undefined,
    hoist: undefined,
    atomic: undefined,
    facetMode: undefined,
    selectors: undefined,
    selectorClauses: undefined,
    setSelectorClause: undefined,
  };
};
