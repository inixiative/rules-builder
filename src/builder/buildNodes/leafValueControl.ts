import { pick } from 'es-toolkit';
import { withComparison } from '../../core/comparison';
import type { BuilderField } from '../../schema/surface';
import { labelledOptions } from '../labelledOptions';
import type { Rec } from './context';
import type { ValueControl } from './controls';
import type { LeafColumn } from './leafColumn';
import { type NodeSite, replaceNode } from './nodeSite';
import { pathChoices } from './pathChoices';
import { valueShapeOf } from './ruleOperator';
import { valueInput, valueOptionsOf } from './valueInput';

const modeOf = (rec: Rec): ValueControl['mode'] => {
  if (rec.bind !== undefined) return 'bind';
  return rec.path !== undefined ? 'path' : 'value';
};

const isAllowed = (value: unknown, field: BuilderField | undefined): boolean =>
  !field?.enumValues ||
  [value].flat().every((v) => typeof v !== 'string' || field.enumValues?.includes(v));

export const leafValueControl = (site: NodeSite, column: LeafColumn): ValueControl => {
  const { ctx } = site;
  const rec = site.node as Rec;
  const mode = modeOf(rec);
  const compareWith = (comparison: Rec) => replaceNode(site, withComparison(rec, comparison));
  return {
    ...valueInput(
      {
        current: rec.value,
        shape: valueShapeOf(rec),
        kind: column.declared?.kind,
        options: valueOptionsOf(column.declared),
        set: (value) => compareWith({ value }),
      },
      ctx,
    ),
    valid: isAllowed(rec.value, column.declared),
    mode,
    modeOptions: labelledOptions(ctx.controlLabels, 'valueMode'),
    setMode: (next) => {
      if (next !== mode) compareWith({ [next]: rec[next] ?? '' });
    },
    path:
      mode === 'path'
        ? { set: (path) => compareWith({ path }), ...pathChoices(site, column) }
        : undefined,
    bind:
      mode === 'bind'
        ? {
            value: rec.bind as string | undefined,
            set: (bind) => compareWith({ ...pick(rec, ['bindOptional']), bind }),
          }
        : undefined,
  };
};
