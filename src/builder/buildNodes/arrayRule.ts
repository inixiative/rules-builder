import type { Condition } from '@inixiative/json-rules';
import { knownValueShape } from '../../schema/surface';
import type { Rec } from './context';

export type ArrayCat = 'presence' | 'count' | 'predicate';
export const arrayCat = (op: string | undefined): ArrayCat => {
  const shape = op === undefined ? undefined : knownValueShape(op, 'array');
  return shape === 'count' || shape === 'predicate' ? shape : 'presence';
};

// One window key set, or dropped when undefined, leaving the rest of the rule as it is.
export const withWindowKey = (
  rec: Rec,
  key: 'orderBy' | 'take' | 'skip',
  value: unknown,
): Condition => {
  const { [key]: _drop, ...rest } = rec;
  return (value === undefined ? rest : { ...rest, [key]: value }) as Condition;
};
