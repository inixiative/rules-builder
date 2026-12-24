import {
  ALL_KINDS,
  type ArrayOperator,
  type DateOperator,
  type FieldKind,
  getArrayOperators,
  getOperatorsForKind,
  type Operator,
  type Positive,
  type RuleTarget,
} from '@inixiative/json-rules';
import type { BuilderField } from './builderField';

const supportedByAllTargets = (
  op: Operator | DateOperator | ArrayOperator,
  targets: RuleTarget[] | undefined,
  perTarget: (t: RuleTarget) => readonly (Operator | DateOperator | ArrayOperator)[],
): boolean => {
  if (!targets || targets.length === 0) return true;
  return targets.every((t) => perTarget(t).includes(op));
};

export const fieldAndDateOperators = (
  kind: FieldKind,
  targets: RuleTarget[] | undefined,
  positive: Positive = false,
): { field: Operator[]; date: DateOperator[] } => {
  const base = getOperatorsForKind(kind, undefined, { positive });
  const field = base.field.filter((op) =>
    supportedByAllTargets(op, targets, (t) => getOperatorsForKind(kind, t).field),
  );
  const date = base.date.filter((op) =>
    supportedByAllTargets(op, targets, (t) => getOperatorsForKind(kind, t).date),
  );
  return { field, date };
};

// Under `positive` an array rule is refused whole (json-rules: it can hold on a missing list).
export const arrayOperators = (
  targets: RuleTarget[] | undefined,
  positive: Positive = false,
): ArrayOperator[] =>
  positive
    ? []
    : getArrayOperators().filter((op) =>
        supportedByAllTargets(op, targets, (t) => getArrayOperators(t)),
      );

/** The operator sets a non-relation field of `kind` offers, intersected across
 *  `targets`. Exposed so a hoist can recompute them when it overrides a leaf's
 *  kind (e.g. an untyped EAV `value` column declared as `Int`). */
export const operatorsForKind = (
  kind: FieldKind,
  targets?: RuleTarget[],
  positive: Positive = false,
): BuilderField['operators'] => ({
  ...fieldAndDateOperators(kind, targets, positive),
  array: [] as ArrayOperator[],
});

/** The operator set for a value whose kind is undeclared — every operator the catalog
 *  offers to any kind, intersected across `targets`. Offered below a `Json` column's
 *  boundary: json-rules resolves nothing under the column, so no kind-specific
 *  narrowing applies there and the kernel compares the traversed value untyped (a
 *  mismatch is an ordinary non-match, not an authoring error). */
export const genericOperators = (
  targets?: RuleTarget[],
  positive: Positive = false,
): BuilderField['operators'] => {
  const field = new Set<Operator>();
  const date = new Set<DateOperator>();
  for (const kind of ALL_KINDS) {
    const ops = fieldAndDateOperators(kind, targets, positive);
    for (const op of ops.field) field.add(op);
    for (const op of ops.date) date.add(op);
  }
  return { field: [...field], date: [...date], array: [] as ArrayOperator[] };
};
