import { own } from '@inixiative/field-map';
import type { Condition } from '@inixiative/json-rules';
import { isEmptyObject } from 'es-toolkit';
import { optionsInPartition } from '../partition';
import type { ViewAt } from '../surface';
import { isDirectCollection, resolveFacet, resolvePath } from './facetPath';
import { conjoinedClauses, facetParts } from './identity';
import type { Facet, FacetTypedValue } from './types';

/** The value column for the type of the option `pick` names, among those the clauses beside it
 *  leave. */
const pickedColumn = (
  targetAt: ViewAt,
  { keyBy, types }: FacetTypedValue,
  pick: Condition,
  clauses: Condition[],
): string | undefined => {
  const { field, operator, value } = pick as { field: string; operator?: string; value?: unknown };
  const column = resolvePath(targetAt, field);
  if (operator !== 'equals' || value == null || column?.kind !== 'leaf') return undefined;
  const { options = [], groupBy = [] } = column.entry;
  const option = optionsInPartition(options, field, groupBy, clauses).find(
    (candidate) => candidate.value === String(value),
  );
  const type = option?.groups?.[groupBy.indexOf(keyBy)];
  return type === undefined ? undefined : own(types, type);
};

/** The element column a collection facet compares under `condition`, its own block: the one
 *  {@link Facet.typedValue} has for the picked option's type, else the facet path's own.
 *  `undefined` for a facet without `typedValue`. */
export const typedValueFieldFor = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const { typedValue, selectors } = facet;
  if (!selectors?.length || !typedValue || isEmptyObject(typedValue.types)) return undefined;
  const resolved = resolveFacet(scope, facet);
  if (!isDirectCollection(resolved)) return undefined;
  const clauses = conjoinedClauses(condition);
  const { picks } = facetParts(facet, clauses);
  for (const { field } of selectors) {
    const pick = picks.find((candidate) => candidate.field === field);
    const column = pick && pickedColumn(resolved.targetAt, typedValue, pick.clause, clauses);
    if (column) return column;
  }
  return resolved.elementLeaf;
};
