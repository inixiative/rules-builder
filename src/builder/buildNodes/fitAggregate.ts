import { type FieldKind, NUMERIC_KINDS } from '@inixiative/json-rules';
import { isEqual, omit } from 'es-toolkit';
import { withoutComparison } from '../../core/comparison';
import { operandClass } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { type AggregateList, readAggregate } from './readAggregate';
import { readsColumn } from './readsColumn';

const compareAlike = (a: FieldKind | undefined, b: FieldKind | undefined): boolean =>
  a === b || [a, b].every((kind) => kind !== undefined && NUMERIC_KINDS.includes(kind));

const withReadableColumn = (site: NodeSite, edited: Rec, list: AggregateList): Rec => {
  const uncoerced = omit(edited, ['coerceType']);
  if (readsColumn(site, uncoerced, list)) return uncoerced;
  return { ...uncoerced, aggregate: omit(uncoerced.aggregate as Rec, ['field']) };
};

/**
 * An edited aggregate rule without what its new mode, column, list or `take` leaves json-rules to
 * refuse. Another mode, column or list goes without
 * - `coerceType`, which read the old column;
 * - its column, where it cannot be read as it is stored.
 *
 * And any edit goes without
 * - the operator, where the mode no longer offers it or a pick turned from one value into a list or
 *   back (`contains` is a substring of one value and a member of a list). An operator the catalog
 *   does not know (a persisted legacy rule) stays;
 * - what it is compared with, when the operator goes or the kind compared changes.
 */
export const fitAggregate = (
  site: NodeSite,
  edited: Rec,
  list: AggregateList,
  editedList = list,
): Rec => {
  const rule = site.node as Rec;
  const isSameRead = editedList === list && isEqual(edited.aggregate, rule.aggregate);
  const fitted = isSameRead ? edited : withReadableColumn(site, edited, editedList);

  const before = readAggregate(rule, list);
  const after = readAggregate(fitted, editedList);
  const operator = edited.operator as string | undefined;
  const keepsOperator =
    operator === undefined ||
    operandClass(operator, 'field') === undefined ||
    (after.isSeveral === before.isSeveral && after.operators.includes(operator));
  if (!keepsOperator) return withoutComparison(omit(fitted, ['operator']));
  return compareAlike(before.kind, after.kind) ? fitted : withoutComparison(fitted);
};
