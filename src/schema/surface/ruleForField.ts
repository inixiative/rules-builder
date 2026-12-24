import type { Condition } from '@inixiative/json-rules';
import type { BuilderField } from './builderField';
import { operandClass } from './valueShape';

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

/** A new rule on a field: its seed, a list's `notEmpty`, or its first operator. */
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

/** The field a new rule starts on. */
export const defaultField = (fields: BuilderField[]): BuilderField | undefined =>
  fields.find(firstOperator) ?? fields.find((f) => f.isList) ?? fields[0];
