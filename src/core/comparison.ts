import { omit, pick } from 'es-toolkit';

type Rec = Record<string, unknown>;

/** What a rule compares with, one at a time: a literal, a column's path, or a name bound when the
 *  rule runs. */
const COMPARISON_KEYS = ['value', 'path', 'bind', 'bindOptional'] as const;

export const comparisonOf = (rule: Rec): Rec => pick(rule, COMPARISON_KEYS);

/** The rule compared with something else. An offset moves whatever is compared, so it stays. */
export const withComparison = (rule: Rec, comparison: Rec): Rec => ({
  ...omit(rule, COMPARISON_KEYS),
  ...comparison,
});

/** The rule with nothing to compare yet, and no offset left to move it. */
export const withoutComparison = (rule: Rec): Rec => omit(rule, [...COMPARISON_KEYS, 'offset']);
