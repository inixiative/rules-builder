import { describeFieldPath } from './describeFieldPath';
import type { FieldPathHop } from './fieldPath';
import type { ViewAt } from './view';

/** The field a path ends on, where one row of the scope reads it: none past a list, whose rows only
 *  an array rule reads, and none below a `Json` column, which declares no fields. */
export const lastHopAt = (scope: ViewAt, path: string): FieldPathHop | undefined => {
  const { hops = [], jsonSubPath = [] } = describeFieldPath(scope, path) ?? {};
  const isPastList = hops.slice(0, -1).some(({ entry }) => entry.isList);
  return isPastList || jsonSubPath.length ? undefined : hops.at(-1);
};
