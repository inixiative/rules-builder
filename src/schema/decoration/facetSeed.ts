import type { Condition } from '@inixiative/json-rules';
import { ruleForField } from '../../builder/nodes';
import type { BuilderField, SurfaceOptions } from '../surface';
import { branchFields } from './branchFields';
import { elementColumn } from './facetElementLeaf';
import { type BranchResolved, type CollectionResolved, resolvePath } from './facetPath';
import { whereConditions } from './identity';
import type { Facet } from './types';

/** A facet's block with one blank row on `column`. Beside a fixed `where` the rows get a group of
 *  their own, so no toggle of theirs reaches it. */
const seedBlock = (facet: Facet, column: BuilderField | undefined): Condition => {
  const identity = whereConditions(facet.where);
  const rows = column ? [ruleForField(column)] : [];
  return { all: identity.length ? [...identity, { all: rows }] : rows };
};

export const branchSeed = (
  facet: Facet,
  { prefix, targetAt }: BranchResolved,
  opts: SurfaceOptions,
): Condition => seedBlock(facet, branchFields(targetAt, prefix, opts)[0]);

/** One array rule per list the path crosses, each under the next of the facet's operators, around
 *  the block: `orders.customFields.value` seeds `orders any ( customFields any ( … value ) )`. */
export const collectionSeed = (
  facet: Facet,
  resolved: CollectionResolved,
  opts: SurfaceOptions,
  [arrayOperator = 'any', ...innerOperators] = facet.defaultWhere ?? [],
): Condition => {
  const { listPath, targetAt, elementLeaf, singleHop } = resolved;
  const array = (condition: Condition) =>
    ({ field: listPath, arrayOperator, condition }) as Condition;
  if (singleHop) return array(seedBlock(facet, elementColumn(facet, resolved, opts)));
  const inner = resolvePath(targetAt, elementLeaf);
  return array({
    all: inner?.kind === 'collection' ? [collectionSeed(facet, inner, opts, innerOperators)] : [],
  });
};
