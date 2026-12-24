import { type Condition, parseScopeRef, pathSegments } from '@inixiative/json-rules';
import { isEqual } from 'es-toolkit';

/** The keys a clause holds its column to, or `undefined` where it names none (another operator, a
 *  path, a binding, or a value not typed yet). */
const pinnedKeys = (clause: Condition): Set<string> | undefined => {
  const { operator, value } = clause as { operator?: string; value?: unknown };
  if (value === undefined || value === null || value === '') return undefined;
  if (operator === 'equals') return new Set([String(value)]);
  return operator === 'in' && Array.isArray(value) ? new Set(value.map(String)) : undefined;
};

/** The names a field reads, in order: `$.tier`, `tier` and `["tier"]` are one column of the current
 *  row. */
const namesOf = (field: string): string[] => {
  const ref = parseScopeRef(field);
  return pathSegments(ref?.depth === 1 ? ref.path : field);
};

/**
 * A grouped field's options, cut to the partition the clauses conjoined with it select on its axes.
 * An axis is a column of the row the field is on: `definition.uuid` is cut by `definition.source`,
 * not by `source`. One clause in `in` form selects a union, and several on one axis intersect.
 */
export const optionsInPartition = <Option extends { groups?: string[] }>(
  options: readonly Option[],
  field: string,
  axes: readonly string[],
  conjoined: Condition[],
): readonly Option[] => {
  const row = namesOf(field).slice(0, -1);
  const pins = conjoined.flatMap((clause) => {
    const keys = pinnedKeys(clause);
    const clauseField = (clause as { field?: unknown }).field;
    if (!keys || typeof clauseField !== 'string') return [];
    const names = namesOf(clauseField);
    const axis = axes.findIndex((path) => isEqual([...row, ...pathSegments(path)], names));
    return axis < 0 ? [] : [{ axis, keys }];
  });
  return options.filter(({ groups }) =>
    pins.every(({ axis, keys }) => groups?.[axis] !== undefined && keys.has(groups[axis])),
  );
};
