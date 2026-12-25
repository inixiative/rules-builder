import {
  ALL_KINDS,
  type ArrayOperator,
  type FieldKind,
  getArrayOperators,
  getOperatorsForKind,
  getValueShape,
  type Positive,
  type RuleTarget,
} from '@inixiative/json-rules';
import { intersection, uniq } from 'es-toolkit';
import type { BuilderField } from './builderField';
import type { SurfaceOptions } from './surfaceOptions';
import { anchorPathOf, type ViewAt } from './view';

type OperatorSet = BuilderField['operators'];

/** What json-rules offers, less what one of `targets` does not run. */
const onEveryTarget = <Op>(
  targets: readonly RuleTarget[] = [],
  offeredOn: (target?: RuleTarget) => Op[],
): Op[] =>
  targets.reduce((offered, target) => intersection(offered, offeredOn(target)), offeredOn());

const setForKind = (
  kind: FieldKind,
  targets: SurfaceOptions['targets'],
  positive: Positive | undefined,
): OperatorSet => {
  const offeredOn = (target?: RuleTarget) => getOperatorsForKind(kind, target, { positive });
  return {
    field: onEveryTarget(targets, (target) => offeredOn(target).field),
    date: onEveryTarget(targets, (target) => offeredOn(target).date),
    array: [],
  };
};

/** The operators of a value of `kind` read at `scope`, whatever the column it is in is declared as:
 *  a facet names the kind of an untyped column. */
export const operatorsForKind = (
  kind: FieldKind,
  scope: ViewAt,
  { targets, positive }: SurfaceOptions,
): OperatorSet =>
  // why: json-rules takes a guarded exclusion on the row's own columns only
  setForKind(kind, targets, anchorPathOf(scope) ? positive && 'strict' : positive);

/** The operators of a value whose kind is undeclared: every one any kind takes. Offered below a
 *  `Json` column, where json-rules resolves nothing: the kernel compares the traversed value
 *  untyped, so a mismatch is an ordinary non-match, not an authoring error. */
export const genericOperators = ({ targets, positive }: SurfaceOptions): OperatorSet => {
  const sets = ALL_KINDS.map((kind) => setForKind(kind, targets, positive && 'strict'));
  return {
    field: uniq(sets.flatMap(({ field }) => field)),
    date: uniq(sets.flatMap(({ date }) => date)),
    array: [],
  };
};

/** The operators of a related list. None under `positive`, which refuses an array rule whole: it can
 *  hold on a missing list. None in SQL, which reads a list column but never a relation's rows. */
export const arrayOperators = ({ targets, positive }: SurfaceOptions): ArrayOperator[] =>
  positive || targets?.includes('toSql') ? [] : onEveryTarget(targets, getArrayOperators);

/** Those of a list of plain values, which has no elements to read: `empty` and `notEmpty`. */
export const presenceOperators = ({ targets, positive }: SurfaceOptions): ArrayOperator[] =>
  positive
    ? []
    : onEveryTarget(targets, getArrayOperators).filter(
        (operator) => getValueShape(operator, 'array') === 'none',
      );
