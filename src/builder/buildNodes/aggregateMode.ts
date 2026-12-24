import {
  AGGREGATE_MODES,
  type AggregateMode,
  aggregateModesForKind,
  isCompiledAggregateMode,
} from '@inixiative/json-rules';
import { type BuilderField, isValueColumn } from '../../schema/surface';

/** A column an aggregate mode reads as it is stored: one of a kind json-rules says it takes. */
export const modeReadsColumn = (field: BuilderField, mode: AggregateMode): boolean =>
  isValueColumn(field) && aggregateModesForKind(field.kind).includes(mode);

/** Whether toPrisma compiles a mode over a column it reads: `false` for a `sum` or `avg` of `Json`,
 *  `undefined` for a `pick`, which is check() only. */
export const columnCompilesToPrisma = (
  { kind }: BuilderField,
  mode: AggregateMode,
): boolean | undefined =>
  isCompiledAggregateMode(mode)
    ? aggregateModesForKind(kind, { compiled: true }).includes(mode)
    : undefined;

export const aggregateModeOrDefault = (mode: string | undefined): AggregateMode =>
  AGGREGATE_MODES.find((known) => known === mode) ?? AGGREGATE_MODES[0];
