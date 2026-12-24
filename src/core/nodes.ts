import { type AggregateRule, type Condition, conditionShape } from '@inixiative/json-rules';
import { groupOperator } from './tree';

export const isGroupNode = (n: Condition): boolean => groupOperator(n) !== undefined;

/** An implication (`{ if, then, else? }`): `then` must hold where `if` does, `else` where it
 *  doesn't. One still missing a part is an implication too. */
export const isIfNode = (n: Condition): boolean => conditionShape(n) === 'if';

export const isArrayNode = (n: Condition): boolean =>
  typeof n === 'object' && n !== null && 'arrayOperator' in n;

/** An aggregate rule (`sum`/`avg`/`pick` over a list) — carries an `aggregate`
 *  descriptor instead of an `arrayOperator`. Built as an {@link ArrayNode} with its
 *  `aggregate` control populated. */
export const isAggregateNode = (n: Condition): boolean =>
  typeof n === 'object' && n !== null && 'aggregate' in n;

/** An aggregate that compares what it picks as it is stored, so the values to choose from are its
 *  column's own. */
export const isRawPick = ({ aggregate, coerceType }: Partial<AggregateRule>): boolean =>
  aggregate?.mode === 'pick' && coerceType === undefined;
