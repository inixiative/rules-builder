import {
  AGGREGATE_MODES,
  type AggregateMode,
  isCompiledAggregateMode,
} from '@inixiative/json-rules';
import { withValueSource } from '../../core/valueSource';
import { AGGREGATE_MODE_LABELS } from '../../schema/aggregateModeLabels';
import { isAggregateColumnReadable, withAggregate } from './aggregateColumn';
import { columnCompilesToPrisma, modeReadsColumn } from './aggregateMode';
import { type AggregateList, aggregateReadingOf } from './aggregateReading';
import type { Rec } from './context';
import type { AggregateControl } from './controls';
import { fieldOptions } from './fieldOptions';
import { fitAggregateComparison } from './fitAggregateComparison';
import { targetsOf } from './issues';
import { commitNode, type NodeSite } from './nodeSite';
import { operatorOptions } from './operatorOptions';
import { valueShapeOf, withOperator } from './ruleOperator';
import { sharedValueControl, valueOptionsOf } from './sharedValueControl';

/** The modes every declared target runs (json-rules decides: `pick` is check() only), and the
 *  authored one. */
const modeOptionsOf = (site: NodeSite, authored: string | undefined) => {
  const isCompiled = targetsOf(site.ctx).some((target) => target !== 'check');
  return AGGREGATE_MODES.filter(
    (mode) => mode === authored || !isCompiled || isCompiledAggregateMode(mode),
  ).map((mode) => ({ value: mode, label: AGGREGATE_MODE_LABELS[mode] }));
};

export const aggregateControl = (site: NodeSite, list: AggregateList): AggregateControl => {
  const rec = site.node as Rec;
  const aggregate = (rec.aggregate ?? {}) as { mode?: string; field?: string };
  const operator = rec.operator as string | undefined;
  const reading = aggregateReadingOf(rec, list, site.ctx.surfaceOpts);
  const { mode, aggregatedField, kind } = reading;
  const edit = (change: { mode?: AggregateMode; field?: string }) => {
    const edited = withAggregate(site, { ...aggregate, mode, ...change }, list);
    commitNode(site, fitAggregateComparison(site, edited, list));
  };

  const columns = list.elements?.fields.filter((f) => modeReadsColumn(f, mode)) ?? [];
  const options = fieldOptions(columns).map((option, i) => ({
    ...option,
    compilesToPrisma: columnCompilesToPrisma(columns[i], mode),
  }));
  const isRawPick = mode === 'pick' && rec.coerceType === undefined;
  return {
    mode,
    modeOptions: modeOptionsOf(site, aggregate.mode),
    setMode: (next) => edit({ mode: next }),
    field: {
      value: aggregate.field,
      options,
      set: (field) => edit({ field }),
      valid: isAggregateColumnReadable(site, rec, list),
      compilesToPrisma: options.find((option) => option.value === aggregate.field)
        ?.compilesToPrisma,
    },
    operator: {
      value: operator,
      options: operatorOptions(reading.operators, site.ctx),
      set: (next) => commitNode(site, withOperator(rec, next, 'field')),
    },
    value: sharedValueControl(
      {
        current: rec.value,
        // A list pick's `contains` takes one member of the list, not a substring.
        shape: operator && reading.isList ? 'scalar' : valueShapeOf(rec),
        kind,
        options: isRawPick ? valueOptionsOf(aggregatedField) : undefined,
        set: (value) => commitNode(site, withValueSource(rec, { value })),
      },
      site.ctx,
    ),
  };
};
