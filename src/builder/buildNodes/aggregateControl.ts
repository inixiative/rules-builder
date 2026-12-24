import {
  AGGREGATE_MODES,
  type AggregateMode,
  isCompiledAggregateMode,
} from '@inixiative/json-rules';
import { withComparison } from '../../core/comparison';
import { AGGREGATE_MODE_LABELS } from '../../schema/aggregateModeLabels';
import { columnCompilesToPrisma, modeReadsColumn } from './aggregateColumns';
import type { Rec } from './context';
import type { AggregateControl } from './controls';
import { fieldOptions } from './fieldOptions';
import { fitAggregate } from './fitAggregate';
import { targetsOf } from './issues';
import { type NodeSite, replaceNode } from './nodeSite';
import { operatorOptions } from './operatorOptions';
import { type AggregateList, readAggregate } from './readAggregate';
import { readsColumn } from './readsColumn';
import { valueShapeOf, withOperator } from './ruleOperator';
import { valueInput, valueOptionsOf } from './valueInput';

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
  const target = (rec.aggregate ?? {}) as { mode?: string; field?: string };
  const operator = rec.operator as string | undefined;
  const reading = readAggregate(rec, list);
  const { mode, read, kind } = reading;
  const edit = (change: { mode?: AggregateMode; field?: string }) =>
    replaceNode(
      site,
      fitAggregate(site, { ...rec, aggregate: { ...target, mode, ...change } }, list),
    );

  const columns = list.columns?.filter((f) => modeReadsColumn(f, mode)) ?? [];
  const options = fieldOptions(columns).map((option, i) => ({
    ...option,
    compilesToPrisma: columnCompilesToPrisma(columns[i], mode),
  }));
  const isRawPick = mode === 'pick' && rec.coerceType === undefined;
  return {
    mode,
    modeOptions: modeOptionsOf(site, target.mode),
    setMode: (next) => edit({ mode: next }),
    field: {
      value: target.field,
      options,
      set: (field) => edit({ field }),
      valid: readsColumn(site, rec, list),
      compilesToPrisma: options.find((option) => option.value === target.field)?.compilesToPrisma,
    },
    operator: {
      value: operator,
      options: operatorOptions(reading.operators, site.ctx),
      set: (next) => replaceNode(site, withOperator(rec, next, 'field')),
    },
    value: valueInput(
      {
        current: rec.value,
        // A list pick's `contains` takes one member of the list, not a substring.
        shape: operator && reading.isSeveral ? 'scalar' : valueShapeOf(rec),
        kind,
        options: isRawPick ? valueOptionsOf(read) : undefined,
        set: (value) => replaceNode(site, withComparison(rec, { value })),
      },
      site.ctx,
    ),
  };
};
