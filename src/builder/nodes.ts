import { type AggregateRule, type Condition, conditionShape } from '@inixiative/json-rules';
import { groupOperator } from '../core/tree';
import { type BuilderField, operandClass } from '../schema/surface';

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

const firstOperator = (
  field: BuilderField,
): { key: 'operator' | 'dateOperator'; op: string } | null => {
  // A field with a date catalog (DateTime) seeds from it: its generic first
  // operator is `equals`, a full-timestamp comparison a calendar-picked day
  // almost never matches.
  if (field.operators.date.length > 0) return { key: 'dateOperator', op: field.operators.date[0] };
  if (field.operators.field.length > 0) return { key: 'operator', op: field.operators.field[0] };
  return null;
};

export const ruleForField = (field: BuilderField, keepId?: string): Condition => {
  const id = keepId ? { __id: keepId } : {};
  // A hoisted collection entry carries its own seed (array node + slice/operator).
  if (field.seed) return { ...(field.seed as object), ...id } as Condition;
  // A list/relation field is an array rule: a predicate/count/presence over its elements.
  if (field.isList) return { field: field.name, arrayOperator: 'notEmpty', ...id } as Condition;
  const { key, op } = firstOperator(field) ?? { key: 'operator', op: 'equals' };
  const takesOperand = operandClass(op, key === 'dateOperator' ? 'date' : 'field') !== 'none';
  return {
    field: field.name,
    [key]: op,
    ...(takesOperand ? { value: '' } : {}),
    ...id,
  } as Condition;
};

export const defaultRule = (fields: BuilderField[]): Condition => {
  const field = fields.find(firstOperator) ?? fields.find((f) => f.isList) ?? fields[0];
  return field ? ruleForField(field) : { field: '', operator: 'equals', value: '' };
};
