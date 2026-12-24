import type { Condition } from '@inixiative/json-rules';
import { sortBy } from 'es-toolkit';
import { ruleForField } from '../../builder/nodes';
import type { BuilderField, SurfaceOptions } from '../surface';
import { branchFields } from './branchFields';
import { whereConditions } from './clauses';
import { elementColumn } from './facetElementLeaf';
import type { BranchResolved, CollectionResolved } from './facetPath';
import type { Facet } from './types';

const hasDropdown = ({ selectors = [] }: Facet, column: BuilderField): boolean =>
  selectors.some(({ field }) => field === column.name);

/** A facet's block with one blank row on `column`. Beside a fixed `where` the rows get a group of
 *  their own, so no toggle of theirs reaches it. That group starts empty for a column with a
 *  dropdown, whose pick stands outside it. */
const seedBlock = (facet: Facet, column: BuilderField | undefined): Condition => {
  const identity = whereConditions(facet.where);
  const rows = column ? [ruleForField(column)] : [];
  if (!identity.length) return { all: rows };
  const isPick = column !== undefined && hasDropdown(facet, column);
  return { all: [...identity, { all: isPick ? [] : rows }] };
};

/** A branch's block starts on a column, and where it can on one without a dropdown, since a row on a
 *  column that has one is a pick. */
export const branchSeed = (
  facet: Facet,
  { prefix, targetAt }: BranchResolved,
  opts: SurfaceOptions,
): Condition => {
  const [first] = sortBy(branchFields(targetAt, prefix, opts), [
    ({ isList }) => isList,
    (column) => hasDropdown(facet, column),
  ]);
  return seedBlock(facet, first);
};

/** One array rule per list the path crosses, each under the next of the facet's operators, around
 *  the block: `orders.customFields.value` seeds `orders any ( customFields any ( … value ) )`. */
export const collectionSeed = (
  facet: Facet,
  resolved: CollectionResolved,
  opts: SurfaceOptions,
  [arrayOperator = 'any', ...innerOperators] = facet.defaultWhere ?? [],
): Condition => {
  const { listPath, inner } = resolved;
  const condition = inner
    ? { all: [collectionSeed(facet, inner, opts, innerOperators)] }
    : seedBlock(facet, elementColumn(facet, resolved, opts));
  return { field: listPath, arrayOperator, condition } as Condition;
};
