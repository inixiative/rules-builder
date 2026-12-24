import {
  type Condition,
  getConditionShapeKeys,
  type OperatorFamily,
  type ValueShape,
  validateRule,
} from '@inixiative/json-rules';
import { difference, omit } from 'es-toolkit';
import { stripMeta } from '../../core/decorate';
import { withoutValueSource } from '../../core/valueSource';
import { knownValueShape, operandClass } from '../../schema/surface';
import type { Rec } from './context';

/** A field or aggregate rule's operator, and the family the key it sits under puts it in. */
export const operatorAndFamilyOf = (rule: Rec): { operator?: string; family: OperatorFamily } =>
  rule.dateOperator === undefined
    ? { operator: rule.operator as string | undefined, family: 'field' }
    : { operator: rule.dateOperator as string, family: 'date' };

export const valueShapeOf = (rule: Rec): ValueShape => {
  const { operator, family } = operatorAndFamilyOf(rule);
  return knownValueShape(operator ?? '', family) ?? 'none';
};

const keysOf = (family: OperatorFamily): string[] => {
  const { required, optional } = getConditionShapeKeys(family);
  return [...required, ...optional];
};

/** The other family's keys this one has no place for: its operator, and `coerceType` and the like
 *  on a date rule. */
const otherFamilyKeys = (family: OperatorFamily): string[] =>
  difference(keysOf(family === 'date' ? 'field' : 'date'), keysOf(family));

const takesOffset = (rule: Rec): boolean =>
  !validateRule(stripMeta(rule as Condition)).errors.some(
    (issue) => issue.code === 'unsupported_offset_operator',
  );

/** The rule under another operator. What it compares with goes when the new operator takes another
 *  shape (`between` over a bare string is an invalid rule with no visible cause) or nothing at all.
 *  An operator the catalog does not know (a persisted legacy rule) has no shape to disagree with. */
export const withOperator = (rule: Rec, operator: string, family: OperatorFamily): Rec => {
  const before = operatorAndFamilyOf(rule);
  const from = operandClass(before.operator ?? '', before.family);
  const to = operandClass(operator, family);
  const keepsValueSource = to !== 'none' && (from === undefined || to === undefined || from === to);
  const next: Rec = {
    ...omit(keepsValueSource ? rule : withoutValueSource(rule), otherFamilyKeys(family)),
    [family === 'date' ? 'dateOperator' : 'operator']: operator,
  };
  return takesOffset(next) ? next : omit(next, ['offset']);
};
