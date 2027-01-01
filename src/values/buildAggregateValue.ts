import {
  aggregateModesForKind,
  type Condition,
  type ValueAggregateMode,
  type ValueExpression,
} from '@inixiative/json-rules';
import { type ArrayNode, buildRoot, type PickOption } from '../builder/buildNodes';
import { fieldOptions } from '../builder/buildNodes/fieldOptions';
import { withNamedOption } from '../builder/withNamedOption';
import { AGGREGATE_MODE_LABELS } from '../schema/aggregateModeLabels';
import type { ControlLabels } from '../schema/controlLabels';
import {
  type BuilderField,
  builderFieldAt,
  describeScopeFields,
  isValueColumn,
  type LensView,
  listElementsAt,
  type SurfaceOptions,
  viewRoot,
} from '../schema/surface';

type Rec = Record<string, unknown>;

export type AggregateListControl = Pick<
  ArrayNode,
  'field' | 'scopes' | 'condition' | 'filter' | 'removeFilter' | 'window'
>;

export type AggregateValueFields = {
  list: AggregateListControl;
  mode: {
    value: ValueAggregateMode;
    options: PickOption<ValueAggregateMode>[];
    set: (mode: ValueAggregateMode) => void;
  };
  /** The element column; `''` selects all rows (offered first). Absent for scalar lists or
   *  when no list relation is selected. */
  field?: {
    value: string;
    options: PickOption[];
    set: (column: string) => void;
  };
  readPaths: (string | undefined)[];
};

// A value aggregate borrows the condition builder's element condition, filter and window by
// building it with a placeholder comparison, and drops every condition-only key on commit.
const COMPARISON = { operator: 'greaterThan', value: 0 };
const withoutConditionKeys = (rule: Condition): Rec => {
  const { operator: _o, value: _v, __id: _i, arrayOperator: _ao, count: _c, ...rest } = rule as Rec;
  return rest;
};

const modeOption = (mode: ValueAggregateMode): PickOption<ValueAggregateMode> => ({
  value: mode,
  label: AGGREGATE_MODE_LABELS[mode] ?? mode,
});

export const buildAggregateFields = ({
  rec,
  view,
  fields,
  maxDepth,
  surfaceOpts,
  controlLabels,
  write,
}: {
  rec: Rec;
  view: LensView;
  fields: BuilderField[];
  maxDepth: number;
  surfaceOpts: SurfaceOptions;
  controlLabels: ControlLabels;
  write: (next: ValueExpression) => void;
}): AggregateValueFields => {
  const rawAgg = rec.aggregate;
  const agg = (rawAgg && typeof rawAgg === 'object' && !Array.isArray(rawAgg) ? rawAgg : {}) as {
    mode?: ValueAggregateMode;
    field?: string;
  };
  const listPath = typeof rec.field === 'string' ? rec.field : '';
  const root = viewRoot(view);
  const listField = listPath ? builderFieldAt(root, listPath, surfaceOpts) : undefined;
  const elementsAt = listPath ? listElementsAt(root, listPath)?.elementsAt : undefined;
  const isScalarList = Boolean(listField?.isList && !listField.relation);

  const listFields = fields.filter((f) => f.isList && f.selectable !== false);
  const listFieldControl: AggregateListControl['field'] = {
    value: listPath,
    options: withNamedOption(fieldOptions(listFields), listPath),
    set: (picked) => write({ field: picked, aggregate: { mode: 'count' } } as ValueExpression),
    valid: Boolean(listField?.isList),
  };

  let relationControls: Pick<
    AggregateListControl,
    'scopes' | 'condition' | 'filter' | 'removeFilter' | 'window'
  > = {};
  if (elementsAt) {
    const built = buildRoot(
      {
        ...rec,
        ...COMPARISON,
        aggregate: { mode: 'sum', ...(agg.field ? { field: agg.field } : {}) },
      } as Condition,
      view,
      listFields,
      maxDepth,
      (next) =>
        write({
          ...withoutConditionKeys(next),
          aggregate: agg.mode ? agg : { ...agg, mode: 'count' },
        } as ValueExpression),
      { surfaceOpts },
    ) as ArrayNode;
    relationControls = {
      scopes: built.scopes,
      condition: built.condition,
      filter: built.filter,
      removeFilter: built.removeFilter,
      window: built.window,
    };
  }

  const itemFields = elementsAt
    ? describeScopeFields(elementsAt, surfaceOpts).filter(isValueColumn)
    : [];
  const columnOptions = withNamedOption(
    itemFields.map((f) => ({ value: f.name, label: f.label })),
    agg.field,
  );
  // The picker offers the elements' own columns; a value may read a related row's too.
  const columnNamed = (name = ''): BuilderField | undefined => {
    const column = elementsAt && name ? builderFieldAt(elementsAt, name, surfaceOpts) : undefined;
    return column && isValueColumn(column) ? column : undefined;
  };
  const itemField = columnNamed(agg.field);
  const modes: ValueAggregateMode[] = itemField
    ? aggregateModesForKind(itemField.kind)
    : isScalarList && listField
      ? aggregateModesForKind(listField.kind)
      : ['count'];
  const currentMode: ValueAggregateMode = agg.mode ?? 'count';
  const modeOptions = withNamedOption(
    modes.map(modeOption),
    agg.mode,
    undefined,
    agg.mode ? (AGGREGATE_MODE_LABELS[agg.mode] ?? agg.mode) : undefined,
  );

  return {
    list: { field: listFieldControl, ...relationControls },
    mode: {
      value: currentMode,
      options: modeOptions,
      set: (mode) => write({ ...rec, aggregate: { ...agg, mode } } as ValueExpression),
    },
    field:
      elementsAt && columnOptions.length > 0
        ? {
            value: agg.field ?? '',
            options: [{ value: '', label: controlLabels.aggregateColumn.rows }, ...columnOptions],
            // A new column may not take the current mode; count of rows is always valid.
            set: (column) => {
              if (!column) {
                const { field: _drop, ...restAgg } = agg;
                write({
                  ...rec,
                  aggregate: { ...restAgg, mode: 'count' },
                } as ValueExpression);
                return;
              }
              const kind = columnNamed(column)?.kind;
              const keep = kind && agg.mode && aggregateModesForKind(kind).includes(agg.mode);
              write({
                ...rec,
                aggregate: { ...agg, mode: keep ? agg.mode : 'count', field: column },
              } as ValueExpression);
            },
          }
        : undefined,
    readPaths: [listPath, agg.field && listPath ? `${listPath}.${agg.field}` : undefined],
  };
};
