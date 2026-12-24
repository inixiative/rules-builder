import { pick } from 'es-toolkit';
import { withValueSource } from '../../core/valueSource';
import { labelledOptions } from '../labelledOptions';
import type { Rec } from './context';
import type { ValueControl } from './controls';
import type { LeafColumn } from './leafColumn';
import { commitNode, type NodeSite } from './nodeSite';
import { pathChoices } from './pathChoices';
import { valueShapeOf } from './ruleOperator';
import { sharedValueControl, valueOptionsOf } from './sharedValueControl';

const modeOf = (rec: Rec): ValueControl['mode'] => {
  if (rec.bind !== undefined) return 'bind';
  return rec.path !== undefined ? 'path' : 'value';
};

export const leafValueControl = (site: NodeSite, column: LeafColumn): ValueControl => {
  const { ctx } = site;
  const rec = site.node as Rec;
  const mode = modeOf(rec);
  const commitValueSource = (valueSource: Rec) =>
    commitNode(site, withValueSource(rec, valueSource));
  return {
    ...sharedValueControl(
      {
        current: rec.value,
        shape: valueShapeOf(rec),
        kind: column.declaredField?.kind,
        options: valueOptionsOf(column.declaredField),
        set: (value) => commitValueSource({ value }),
      },
      ctx,
    ),
    mode,
    modeOptions: labelledOptions(ctx.controlLabels, 'valueMode'),
    setMode: (next) => {
      if (next !== mode) commitValueSource({ [next]: rec[next] ?? '' });
    },
    path:
      mode === 'path'
        ? { set: (path) => commitValueSource({ path }), ...pathChoices(site, column) }
        : undefined,
    bind:
      mode === 'bind'
        ? {
            value: rec.bind as string | undefined,
            set: (bind) => commitValueSource({ ...pick(rec, ['bindOptional']), bind }),
          }
        : undefined,
  };
};
