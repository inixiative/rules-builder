import {
  type AggregateMode,
  aggregateResultType,
  type FieldKind,
  getAggregateOperators,
  isCompiledAggregateMode,
  picksOne,
} from '@inixiative/json-rules';
import { isRawPick } from '../../core/nodes';
import { type BuilderField, builderFieldAt, type SurfaceOptions } from '../../schema/surface';
import { aggregateModeOrDefault } from './aggregateMode';
import type { Rec } from './context';
import type { PickOption } from './controls';
import type { Scope } from './scope';
import { valueOptionsOf } from './sharedValueControl';

/** The list an aggregate reads: its elements, or none where they are plain values and the list
 *  field itself is what is read. */
export type AggregateList = { field?: BuilderField; elements?: Scope };

/** What an aggregate rule reads, and how what comes out compares. */
export type AggregateReading = {
  mode: AggregateMode;
  /** A pick of several values compares as a list. */
  isList: boolean;
  operators: readonly string[];
  /** What the result compares as: a number while a `sum` or an `avg` has no column yet. */
  kind?: FieldKind;
  /** The values a pick can give, where its column has a fixed set and is read as stored. */
  options?: PickOption[];
};

/** A column of the elements, or of a row they point to (`customer.age`). */
const columnNamed = (elements: Scope, name: string | undefined, opts: SurfaceOptions) =>
  name === undefined
    ? undefined
    : (elements.fields.find((f) => f.name === name) ?? builderFieldAt(elements.at, name, opts));

export const aggregateReadingOf = (
  rec: Rec,
  { field, elements }: AggregateList,
  opts: SurfaceOptions,
): AggregateReading => {
  const aggregate = (rec.aggregate ?? {}) as { mode?: string; field?: string };
  const mode = aggregateModeOrDefault(aggregate.mode);
  const aggregatedField = elements ? columnNamed(elements, aggregate.field, opts) : field;
  const isList = mode === 'pick' && !picksOne(rec);
  const result = aggregateResultType(mode, aggregatedField?.kind, {
    coerceType: rec.coerceType as FieldKind | undefined,
  });
  return {
    mode,
    isList,
    operators: getAggregateOperators(mode, { list: isList }),
    kind: result?.kind ?? (isCompiledAggregateMode(mode) ? 'Float' : undefined),
    options: isRawPick(rec) ? valueOptionsOf(aggregatedField) : undefined,
  };
};
