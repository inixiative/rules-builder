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

// For compiled aggregate modes (`sum`/`avg`) over a readable column: whether toPrisma compiles it
// (`true` for numeric scalars, `false` for `Json`, `undefined` for `pick` or non-readable columns).
export const columnCompilesToPrisma = (
  field: BuilderField,
  mode: AggregateMode,
): boolean | undefined =>
  isCompiledAggregateMode(mode) && modeReadsColumn(field, mode)
    ? aggregateModesForKind(field.kind, { compiled: true }).includes(mode)
    : undefined;

export const aggregateModeOf = (mode: string | undefined): AggregateMode =>
  (AGGREGATE_MODES as readonly string[]).includes(mode ?? '')
    ? (mode as AggregateMode)
    : (AGGREGATE_MODES[0] as AggregateMode);
