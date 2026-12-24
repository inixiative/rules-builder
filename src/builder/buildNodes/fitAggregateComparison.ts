import { type FieldKind, NUMERIC_KINDS } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { withoutValueSource } from '../../core/valueSource';
import { operandClass } from '../../schema/surface';
import { type AggregateList, aggregateReadingOf } from './aggregateReading';
import type { Rec } from './context';

const kindsCompareAlike = (a: FieldKind | undefined, b: FieldKind | undefined): boolean =>
  a === b || [a, b].every((kind) => kind !== undefined && NUMERIC_KINDS.includes(kind));

/**
 * An edited aggregate rule without the parts of its comparison that what it reads now does not take:
 * - the operator, where the mode no longer offers it or a pick turned from one value into a list or
 *   back (`contains` is a substring of one value and a member of a list). An operator the catalog
 *   does not know (a persisted legacy rule) stays;
 * - what it is compared with, when the operator goes or the kind compared changes.
 */
export const fitAggregateComparison = (
  rule: Rec,
  edited: Rec,
  list: AggregateList,
  editedList = list,
): Rec => {
  const before = aggregateReadingOf(rule, list);
  const after = aggregateReadingOf(edited, editedList);
  const operator = edited.operator as string | undefined;
  const keepsOperator =
    operator === undefined ||
    operandClass(operator, 'field') === undefined ||
    (after.isList === before.isList && after.operators.includes(operator));
  if (!keepsOperator) return withoutValueSource(omit(edited, ['operator']));
  return kindsCompareAlike(before.kind, after.kind) ? edited : withoutValueSource(edited);
};
