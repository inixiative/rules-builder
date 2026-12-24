import { own } from '@inixiative/field-map';
import type { Condition } from '@inixiative/json-rules';
import { compact, isEmptyObject } from 'es-toolkit';
import { optionsInPartition } from '../partition';
import type { ViewAt } from '../surface';
import { conjoinedClauses } from './clauses';
import { facetParts } from './facetParts';
import { isDirectCollection, resolveFacet, resolvePath } from './facetPath';
import type { Facet, FacetTypedValue } from './types';

/** The element columns that may hold a collection facet's value: its path's own, and one for each
 *  type. */
export const valueColumns = ({ typedValue }: Facet, elementLeaf: string | undefined): string[] =>
  compact([elementLeaf, ...Object.values(typedValue?.types ?? {})]);

/** The value column for the type of the option a selector's `clause` picks, among those the clauses
 *  beside it leave. */
const pickedColumn = (
  targetAt: ViewAt,
  { keyBy, types }: FacetTypedValue,
  clause: Condition,
  clauses: Condition[],
): string | undefined => {
  const { field, operator, value } = clause as {
    field: string;
    operator?: string;
    value?: unknown;
  };
  const selector = resolvePath(targetAt, field);
  if (operator !== 'equals' || value == null || selector?.kind !== 'leaf') return undefined;
  const { options = [], groupBy = [] } = selector.entry;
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
  const { selectorClauses } = facetParts(facet, clauses);
  for (const { field } of selectors) {
    const picked = selectorClauses.find((candidate) => candidate.field === field);
    const column = picked && pickedColumn(resolved.targetAt, typedValue, picked.clause, clauses);
    if (column) return column;
  }
  return resolved.elementLeaf;
};
