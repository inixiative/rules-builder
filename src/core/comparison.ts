import { omit, pick, pickBy } from 'es-toolkit';

type Rec = Record<string, unknown>;

/** What a rule compares with, one at a time: a literal, a column's path, or a name bound when the
 *  rule runs. */
const COMPARISON_KEYS = ['value', 'path', 'bind'] as const;

export const comparisonOf = (rule: Rec): Rec =>
  pickBy(pick(rule, [...COMPARISON_KEYS]), (compared) => compared !== undefined);

export const withComparison = (rule: Rec, comparison: Rec): Rec => ({
  ...omit(rule, [...COMPARISON_KEYS]),
  ...comparison,
});
