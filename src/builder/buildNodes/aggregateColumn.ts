import type { AggregateMode, Condition } from '@inixiative/json-rules';
import { omit, pick } from 'es-toolkit';
import { describeFieldPath, type ViewAt } from '../../schema/surface';
import type { AggregateList } from './aggregateReading';
import type { Rec } from './context';
import { lensIssues } from './issues';
import type { NodeSite } from './nodeSite';

const namesValueColumn = (at: ViewAt, name: string): boolean => {
  const last = describeFieldPath(at, name)?.hops.at(-1);
  return last !== undefined && !last.relation && !last.entry.isList;
};

/** Whether an aggregate can read what it names. json-rules says what its mode and `coerceType`
 *  take; over rows it also has to name one value on each, which json-rules does not ask. */
export const isAggregateColumnReadable = (
  site: NodeSite,
  rule: Rec,
  { field, elements }: AggregateList,
): boolean => {
  // why: json-rules takes a rule whose field is empty
  if (!rule.field) return false;
  // why: and one over a single related row, which `check()` throws on
  if (field?.relation && !field.isList) return false;
  const { field: column } = (rule.aggregate ?? {}) as { field?: string };
  if (elements && !namesValueColumn(elements.at, column ?? '')) return false;
  const alone = {
    ...pick(rule, ['field', 'aggregate', 'coerceType']),
    operator: 'equals',
    value: 0,
  };
  return !lensIssues(site, alone as Rec as Condition).some(
    (issue) => issue.path === column || issue.path === rule.field,
  );
};

/** An aggregate rule under another mode or over another column. `coerceType`, which says how the old
 *  column is read, stays with it while the mode takes it; a column the mode cannot read goes. */
export const withAggregate = (
  site: NodeSite,
  aggregate: { mode: AggregateMode; field?: string },
  list: AggregateList,
): Rec => {
  const rec = site.node as Rec;
  const asCoerced: Rec = { ...rec, aggregate };
  const asStored = omit(asCoerced, ['coerceType']);
  const isSameColumn = aggregate.field === (rec.aggregate as Rec | undefined)?.field;
  const candidates = isSameColumn ? [asCoerced, asStored] : [asStored];
  return (
    candidates.find((candidate) => isAggregateColumnReadable(site, candidate, list)) ?? {
      ...asStored,
      aggregate: { mode: aggregate.mode },
    }
  );
};
