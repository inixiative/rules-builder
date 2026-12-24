import { omit } from 'es-toolkit';
import type { Rec } from './context';

/** The rule with a key set, or without it where the value is `undefined`. */
export const withKey = (rule: Rec, key: string, value: unknown): Rec =>
  value === undefined ? omit(rule, [key]) : { ...rule, [key]: value };
