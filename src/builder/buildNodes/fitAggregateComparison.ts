import { NUMERIC_KINDS } from '@inixiative/json-rules';
import { isEqual, omit } from 'es-toolkit';
import { withoutValueSource } from '../../core/valueSource';
import { operandClass } from '../../schema/surface';
import { type AggregateList, type AggregateReading, aggregateReadingOf } from './aggregateReading';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';

const isNumeric = ({ kind }: AggregateReading): boolean =>
  kind !== undefined && NUMERIC_KINDS.includes(kind);

const offeredValues = ({ options }: AggregateReading) => options?.map(({ value }) => value);

/** Values of one kind compare alike, as all numbers do, where the same ones are offered. */
const comparesAlike = (a: AggregateReading, b: AggregateReading): boolean =>
  (a.kind === b.kind || (isNumeric(a) && isNumeric(b))) &&
  isEqual(offeredValues(a), offeredValues(b));

/**
 * An edited aggregate rule without the parts of its comparison that what it reads now does not take:
 * - the operator, where the mode no longer offers it or a pick turned from one value into a list or
 *   back (`contains` is a substring of one value and a member of a list). An operator the catalog
 *   does not know (a persisted legacy rule) stays;
 * - what it is compared with, when the operator goes or what is read compares as something else.
 */
export const fitAggregateComparison = (
  { node, ctx }: NodeSite,
  edited: Rec,
  list: AggregateList,
  editedList = list,
): Rec => {
  const before = aggregateReadingOf(node as Rec, list, ctx.surfaceOpts);
  const after = aggregateReadingOf(edited, editedList, ctx.surfaceOpts);
  const operator = edited.operator as string | undefined;
  const keepsOperator =
    operator === undefined ||
    operandClass(operator, 'field') === undefined ||
    (after.isList === before.isList && after.operators.includes(operator));
  if (!keepsOperator) return withoutValueSource(omit(edited, ['operator']));
  return comparesAlike(before, after) ? edited : withoutValueSource(edited);
};
