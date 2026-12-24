import type { Condition } from '@inixiative/json-rules';
import { ruleForField } from '../../builder/nodes';
import type { BuilderField, SurfaceOptions } from '../surface';
import { branchFields } from './branchFields';
import { whereConditions } from './clauses';
import { elementColumn } from './facetElementLeaf';
import type { BranchResolved, CollectionResolved } from './facetPath';
import type { Facet } from './types';

/** A facet's block with one blank row on `column`. Beside a fixed `where` the rows get a group of
 *  their own, so no toggle of theirs reaches it. */
const seedBlock = (facet: Facet, column: BuilderField | undefined): Condition => {
  const identity = whereConditions(facet.where);
  const rows = column ? [ruleForField(column)] : [];
  return { all: identity.length ? [...identity, { all: rows }] : rows };
};

/** A branch's block starts on the first column without a dropdown, since a row on one with it is a
 *  pick. */
export const branchSeed = (
  facet: Facet,
  { prefix, targetAt }: BranchResolved,
  opts: SurfaceOptions,
): Condition => {
  const selected = facet.selectors?.map(({ field }) => field) ?? [];
  const fields = branchFields(targetAt, prefix, opts);
  const unselected = fields.find(({ name, isList }) => !isList && !selected.includes(name));
  return seedBlock(facet, unselected ?? fields[0]);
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
