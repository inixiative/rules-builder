import {
  AGGREGATE_MODES,
  type AggregateMode,
  aggregateModesForKind,
  aggregateResultType,
  FieldKind,
  isCompiledAggregateMode,
} from '@inixiative/json-rules';
import type { BuilderField } from '../../schema/surface';

// What an aggregate mode reads of a kind: what json-rules says the mode takes of it.
export const modeReadsKind = (kind: FieldKind | undefined, mode: AggregateMode): boolean =>
  kind !== undefined && aggregateModesForKind(kind).includes(mode);

// A column an aggregate mode reads: a non-relation, non-list column of a kind the mode takes.
export const modeReadsColumn = (field: BuilderField, mode: AggregateMode): boolean =>
  !field.relation && !field.isList && modeReadsKind(field.kind, mode);

// For compiled aggregate modes (`sum`/`avg`) over a readable column: whether toPrisma compiles it
// (`true` for numeric scalars, `false` for `Json`, `undefined` for `pick` or non-readable columns).
export const columnCompilesToPrisma = (
  field: BuilderField,
  mode: AggregateMode,
): boolean | undefined =>
  isCompiledAggregateMode(mode) && modeReadsColumn(field, mode)
    ? aggregateModesForKind(field.kind, { compiled: true }).includes(mode)
    : undefined;

// The kind an aggregate rule's value is compared as: json-rules' aggregateResultType, with a
// Float fallback while a numeric aggregate (`sum` / `avg`) has no column picked yet.
export const aggregateComparedKind = (
  mode: AggregateMode,
  elementKind: FieldKind | undefined,
  coerceType: unknown,
): FieldKind | undefined =>
  aggregateResultType(mode, elementKind, {
    coerceType: coerceType as FieldKind | undefined,
  })?.kind ?? (isCompiledAggregateMode(mode) ? FieldKind.Float : undefined);

export const aggregateModeOf = (mode: string | undefined): AggregateMode =>
  (AGGREGATE_MODES as readonly string[]).includes(mode ?? '')
    ? (mode as AggregateMode)
    : (AGGREGATE_MODES[0] as AggregateMode);
