import { omit, pick } from 'es-toolkit';

type Rec = Record<string, unknown>;

/** What a rule compares with, one at a time: a literal, a column's path, or a name bound when the
 *  rule runs. */
const VALUE_SOURCE_KEYS = ['value', 'path', 'bind', 'bindOptional'] as const;

export const valueSourceOf = (rule: Rec): Rec => pick(rule, VALUE_SOURCE_KEYS);

/** The rule compared with something else. An offset moves whatever is compared, so it stays. */
export const withValueSource = (rule: Rec, valueSource: Rec): Rec => ({
  ...omit(rule, VALUE_SOURCE_KEYS),
  ...valueSource,
});

/** The rule with nothing to compare yet, and no offset left to move it. */
export const withoutValueSource = (rule: Rec): Rec => omit(rule, [...VALUE_SOURCE_KEYS, 'offset']);
