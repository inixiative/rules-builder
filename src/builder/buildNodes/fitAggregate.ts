import { type FieldKind, NUMERIC_KINDS } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { withoutComparison } from '../../core/comparison';
import { operandClass } from '../../schema/surface';
import type { Rec } from './context';
import { type AggregateList, readAggregate } from './readAggregate';

const compareAlike = (a: FieldKind | undefined, b: FieldKind | undefined): boolean =>
  a === b || [a, b].every((kind) => kind !== undefined && NUMERIC_KINDS.includes(kind));

/**
 * An edited aggregate rule without what its new mode, column, list or `take` leaves json-rules to
 * refuse:
 * - the column, where the mode does not read it;
 * - `coerceType`, unless the same mode still reads the same column;
 * - the operator, where the mode no longer offers it or a pick turned from one value into a list or
 *   back (`contains` is a substring of one value and a member of a list). An operator the catalog
 *   does not know (a persisted legacy rule) stays;
 * - what it is compared with, when the operator goes or the kind compared changes.
 */
export const fitAggregate = (
  rule: Rec,
  edited: Rec,
  list: AggregateList,
  editedList = list,
): Rec => {
  const before = readAggregate(rule, list);
  const { mode, read, isReadable } = readAggregate(edited, editedList);
  const column = editedList.columns && isReadable ? read?.name : undefined;
  const isSameRead = mode === before.mode && (!list.columns || column === before.read?.name);
  const fitted: Rec = {
    ...omit(edited, isSameRead ? [] : ['coerceType']),
    aggregate: { mode, ...(column === undefined ? {} : { field: column }) },
  };

  const after = readAggregate(fitted, editedList);
  const operator = edited.operator as string | undefined;
  const keepsOperator =
    operator === undefined ||
    operandClass(operator, 'field') === undefined ||
    (after.isSeveral === before.isSeveral && after.operators.includes(operator));
  if (!keepsOperator) return withoutComparison(omit(fitted, ['operator']));
  return compareAlike(before.kind, after.kind) ? fitted : withoutComparison(fitted);
};
