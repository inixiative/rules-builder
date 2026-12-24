import { own } from '@inixiative/field-map';
import type { Condition } from '@inixiative/json-rules';
import { isEmptyObject, without } from 'es-toolkit';
import { optionsInPartition } from '../partition';
import type { ViewAt } from '../surface';
import { isDirectCollection, resolvePath } from './facetPath';
import { conjoinedClauses, pickedFields } from './identity';
import { selectorsApply } from './selectorClause';
import type { Facet, FacetTypedValue } from './types';

type ResolvedTypedValue = FacetTypedValue & { targetAt: ViewAt; elementLeaf?: string };

export const resolveTypedValue = (scope: ViewAt, facet: Facet): ResolvedTypedValue | undefined => {
  const { typedValue, path } = facet;
  if (!typedValue || isEmptyObject(typedValue.types)) return undefined;
  if (!selectorsApply(scope, facet)) return undefined;
  const resolved = resolvePath(scope, path);
  if (!isDirectCollection(resolved)) return undefined;
  return { ...typedValue, targetAt: resolved.targetAt, elementLeaf: resolved.elementLeaf };
};

export const matchesValueField = (field: string, name: string): boolean =>
  field === name || field.startsWith(`${name}.`);

/** The value column for the type of the option `pick` names, among those the clauses beside it leave. */
const pickedColumn = (
  { targetAt, keyBy, types }: ResolvedTypedValue,
  field: string,
  pick: Condition,
  clauses: Condition[],
): string | undefined => {
  const { operator, value } = pick as { operator?: string; value?: unknown };
  const column = resolvePath(targetAt, field);
  if (operator !== 'equals' || value == null || column?.kind !== 'leaf') return undefined;
  const { options = [], groupBy = [] } = column.entry;
  const option = optionsInPartition(options, field, groupBy, without(clauses, pick)).find(
    (candidate) => candidate.value === String(value),
  );
  const type = option?.groups?.[groupBy.indexOf(keyBy)];
  return type === undefined ? undefined : own(types, type);
};

export const activeTypedValueField = (
  typedValue: ResolvedTypedValue,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const clauses = conjoinedClauses(condition);
  const picked = pickedFields(facet, clauses);
  for (const { field } of facet.selectors ?? []) {
    const at = picked.indexOf(field);
    const column = at < 0 ? undefined : pickedColumn(typedValue, field, clauses[at], clauses);
    if (column) return column;
  }
  return typedValue.elementLeaf;
};

/** The element column a collection facet compares under `condition`, its own block: the one
 *  {@link Facet.typedValue} has for the picked option's type, else the facet path's own.
 *  `undefined` for a facet without `typedValue`. */
export const typedValueFieldFor = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const typedValue = resolveTypedValue(scope, facet);
  return typedValue && activeTypedValueField(typedValue, facet, condition);
};
