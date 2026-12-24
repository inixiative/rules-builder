import type { Condition } from '@inixiative/json-rules';
import { pick } from 'es-toolkit';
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
