import type { AggregateMode, Condition } from '@inixiative/json-rules';
import { omit, pick } from 'es-toolkit';
import { describeFieldPath, type ViewAt } from '../../schema/surface';
import type { Rec } from './context';
import { lensIssues } from './issues';
import type { NodeSite } from './nodeSite';
import type { AggregateList } from './readAggregate';

const isOneValue = (at: ViewAt, name: string): boolean => {
  const last = describeFieldPath(at, name)?.hops.at(-1);
  return last !== undefined && !last.relation && !last.entry.isList;
};

/** Whether an aggregate can read what it names. json-rules says what its mode and `coerceType`
 *  take; over rows it also has to name one value on each, which json-rules does not ask. */
export const readsColumn = (
  site: NodeSite,
  rule: Rec,
  { elementFields, elementsAt }: AggregateList,
): boolean => {
  const { field: column } = (rule.aggregate ?? {}) as { field?: string };
  if (elementFields && !(elementsAt && column !== undefined && isOneValue(elementsAt, column)))
    return false;
  const alone = {
    ...pick(rule, ['field', 'aggregate', 'coerceType']),
    operator: 'equals',
    value: 0,
  };
  const named = column ?? rule.field;
  return !lensIssues(site, alone as Rec as Condition).some((issue) => issue.path === named);
};

/** An aggregate rule under another mode or over another column. `coerceType`, which says how the old
 *  column is read, stays with it while the mode takes it; a column the mode cannot read goes. */
export const withAggregate = (
  site: NodeSite,
  aggregate: { mode: AggregateMode; field?: string },
  list: AggregateList,
): Rec => {
  const rec = site.node as Rec;
  const asAuthored: Rec = { ...rec, aggregate };
  const asStored = omit(asAuthored, ['coerceType']);
  const isSameColumn = aggregate.field === (rec.aggregate as Rec | undefined)?.field;
  const readings = isSameColumn ? [asAuthored, asStored] : [asStored];
  return (
    readings.find((reading) => readsColumn(site, reading, list)) ?? {
      ...asStored,
      aggregate: { mode: aggregate.mode },
    }
  );
};
