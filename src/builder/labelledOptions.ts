import type { PickOption } from './buildNodes';

/** A label table as picker options, in the table's order. */
export const labelledOptions = (labels: Record<string, string>): PickOption[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
