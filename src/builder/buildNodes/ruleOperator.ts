import {
  type Condition,
  type OperatorFamily,
  type ValueShape,
  validateRule,
} from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { withoutComparison } from '../../core/comparison';
import { knownValueShape, operandClass } from '../../schema/surface';
import type { Rec } from './context';

/** A field or aggregate rule's operator, and the family the key it sits under puts it in. */
export const operatorOf = (rule: Rec): { operator?: string; family: OperatorFamily } =>
  rule.dateOperator === undefined
    ? { operator: rule.operator as string | undefined, family: 'field' }
    : { operator: rule.dateOperator as string, family: 'date' };

export const valueShapeOf = (rule: Rec): ValueShape => {
  const { operator, family } = operatorOf(rule);
  return knownValueShape(operator ?? '', family) ?? 'none';
};

const takesOffset = (rule: Rec): boolean =>
  !validateRule(rule as Condition).errors.some(
    (issue) => issue.code === 'unsupported_offset_operator',
  );

/** The rule under another operator. What it compares with goes when the new operator takes another
 *  shape (`between` over a bare string is an invalid rule with no visible cause) or nothing at all.
 *  An operator the catalog does not know (a persisted legacy rule) has no shape to disagree with. */
export const withOperator = (rule: Rec, operator: string, family: OperatorFamily): Rec => {
  const before = operatorOf(rule);
  const from = operandClass(before.operator ?? '', before.family);
  const to = operandClass(operator, family);
  const survives = to !== 'none' && (from === undefined || to === undefined || from === to);
  const next = {
    ...omit(survives ? rule : withoutComparison(rule), ['operator', 'dateOperator']),
    [family === 'date' ? 'dateOperator' : 'operator']: operator,
  };
  return takesOffset(next) ? next : omit(next, ['offset']);
};
