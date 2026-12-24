import type { Positive, RuleTarget } from '@inixiative/json-rules';
import type { ControlLabels } from '../controlLabels';
import type { DecorationLabels } from '../decor';
import type { OPERATOR_LABELS } from '../operatorLabels';

export type SurfaceOptions = {
  targets?: RuleTarget[];
  /** A `where` that may read positive conditions only (json-rules `validateRule({ positive })`,
   *  e.g. an entitlement's narrowing): only operators that can't hold on a missing value, and no
   *  array, aggregate or `if` rule. `'guardedExclusions'` also offers `notEquals` and `notIn` on
   *  the row's own columns, valid with an `exists` on the column in the rule's outer `all`. */
  positive?: Positive;
  /** With `positive`: the key column of a row (json-rules `validateRule({ rowKey })`), beside
   *  whose `exists` a null check on that row is positive (`id`, `org.id` for `org.deletedAt`). */
  rowKey?: string;
  /** Structured field, path, model, and value decor ({@link DecorationLabels}). */
  labels?: DecorationLabels;
  /** Operator labels by operator name, over {@link OPERATOR_LABELS}. */
  operatorLabels?: Partial<Record<keyof typeof OPERATOR_LABELS, string>>;
  /** Control choice labels by table, over {@link CONTROL_LABELS}. */
  controlLabels?: { [Table in keyof ControlLabels]?: Partial<ControlLabels[Table]> };
};
