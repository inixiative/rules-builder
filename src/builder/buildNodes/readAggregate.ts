import {
  type AggregateMode,
  aggregateResultType,
  type FieldKind,
  getAggregateOperators,
  isCompiledAggregateMode,
  picksOne,
} from '@inixiative/json-rules';
import type { BuilderField, ViewAt } from '../../schema/surface';
import { aggregateModeOf } from './aggregateColumns';
import type { Rec } from './context';

/** The list an aggregate reads: its elements' columns and the visit the lens shows them on, or
 *  neither where its elements are plain values and the list field itself is what is read. */
export type AggregateList = { field?: BuilderField; columns?: BuilderField[]; at?: ViewAt };

/** What an aggregate rule reads, and how what comes out compares. */
export type AggregateReading = {
  mode: AggregateMode;
  /** What the values read are: the target column, or the list of plain values. */
  read?: BuilderField;
  /** A pick of several values compares as a list. */
  isSeveral: boolean;
  operators: readonly string[];
  /** What the result compares as: a number while a `sum` or an `avg` has no column yet. */
  kind?: FieldKind;
};

export const readAggregate = (rec: Rec, { field, columns }: AggregateList): AggregateReading => {
  const target = (rec.aggregate ?? {}) as { mode?: string; field?: string };
  const mode = aggregateModeOf(target.mode);
  const read = columns ? columns.find((f) => f.name === target.field) : field;
  const isSeveral = mode === 'pick' && !picksOne(rec);
  const result = aggregateResultType(mode, read?.kind, {
    coerceType: rec.coerceType as FieldKind | undefined,
  });
  return {
    mode,
    read,
    isSeveral,
    operators: getAggregateOperators(mode, { list: isSeveral }),
    kind: result?.kind ?? (isCompiledAggregateMode(mode) ? 'Float' : undefined),
  };
};
