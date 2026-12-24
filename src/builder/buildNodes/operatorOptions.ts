import { OPERATOR_LABELS } from '../../schema/operatorLabels';
import type { Ctx } from './context';
import type { PickOption } from './controls';

const operatorLabel = (operator: string, ctx: Ctx): string =>
  ctx.surfaceOpts.operatorLabels?.[operator as keyof typeof OPERATOR_LABELS] ??
  OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ??
  operator;

export const operatorOptions = (operators: readonly string[], ctx: Ctx): PickOption[] =>
  operators.map((operator) => ({ value: operator, label: operatorLabel(operator, ctx) }));
