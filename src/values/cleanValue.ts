import {
  type Categorization,
  type Condition,
  coerceValue,
  type Lens,
  type LensNarrowing,
  listItems,
  type ValueExpression,
  valueExpressionShape,
} from '@inixiative/json-rules';
import { cleanCondition } from '../core/decorate';

type Rec = Record<string, unknown>;

/** Internal: placeholder comparison used when editing or coercing a value aggregate as an
 *  aggregate rule, and its matching strip step. */
export const AGGREGATE_RULE_COMPARISON = { operator: 'greaterThan', value: 0 } as const;

export const stripAggregateComparison = (rule: Condition): ValueExpression => {
  const { operator: _o, value: _v, __id: _i, ...rest } = rule as Rec;
  return rest as ValueExpression;
};

// Each condition a value holds, cleaned as the rule builder cleans one: editor metadata off, the
// coercion stamped from the lens. An aggregate's element condition and filter are coerced in the
// relation's scope by coercing it as the aggregate rule it is, then dropping the comparison.
const cleanAt = (expr: ValueExpression, lens: Lens | LensNarrowing): ValueExpression => {
  const rec = expr as Rec;
  switch (valueExpressionShape(expr)) {
    case 'if':
      return {
        ...rec,
        if: cleanCondition(rec.if as Condition, lens, true),
        then: cleanAt(rec.then as ValueExpression, lens),
        ...(rec.else !== undefined ? { else: cleanAt(rec.else as ValueExpression, lens) } : {}),
      } as ValueExpression;
    case 'list': {
      const items = listItems(expr).map((item) => cleanAt(item as ValueExpression, lens));
      return (Array.isArray(expr) ? items : { ...rec, list: items }) as ValueExpression;
    }
    case 'aggregate': {
      const asRule = cleanCondition(
        { ...rec, ...AGGREGATE_RULE_COMPARISON } as Condition,
        lens,
        true,
      );
      return stripAggregateComparison(asRule);
    }
    default:
      return expr;
  }
};

/** A value expression as the editor emits it: editor metadata off, every condition it holds
 *  coerced from the lens (`coerceRule`), and its aggregates stamped (`coerceValue`). */
export const cleanValue = (expr: ValueExpression, lens: Lens | LensNarrowing): ValueExpression => {
  const cleaned = cleanAt(expr, lens);
  try {
    return coerceValue(cleaned, lens);
  } catch {
    // A value json-rules can't read yet (mid-edit) is emitted as written; its issues show.
    return cleaned;
  }
};

/** A categorization as the editor emits it: each case's condition and value cleaned, and the
 *  default. */
export const cleanCategorization = (
  categorization: Categorization,
  lens: Lens | LensNarrowing,
): Categorization => ({
  ...categorization,
  cases: categorization.cases.map((category) => ({
    if: cleanCondition(category.if, lens, true),
    then: cleanValue(category.then, lens),
  })),
  ...(categorization.default !== undefined
    ? { default: cleanValue(categorization.default, lens) }
    : {}),
});
