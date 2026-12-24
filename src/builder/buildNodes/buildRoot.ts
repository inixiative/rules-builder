import { type Condition, validateRule } from '@inixiative/json-rules';
import { mapValues } from 'es-toolkit';
import { stripMeta } from '../../core/decorate';
import { CONTROL_LABELS, type ControlLabels } from '../../schema/controlLabels';
import { type Decoration, surfaceOptionsWithLabels } from '../../schema/decoration';
import {
  type BuilderField,
  type LensView,
  type SurfaceOptions,
  schemaOf,
  viewRoot,
} from '../../schema/surface';
import { buildNode } from './buildNode';
import type { Ctx } from './context';
import { clearSyntheticEmpty } from './emptyGroup';
import type { BuilderNode } from './nodeTypes';

const controlLabelsOf = ({ controlLabels }: SurfaceOptions): ControlLabels =>
  mapValues(CONTROL_LABELS, (labels, table) => ({
    ...labels,
    ...controlLabels?.[table],
  })) as ControlLabels;

/** The root is the condition itself — never synthetically wrapped. Only an absent condition
 *  becomes `empty` — a blank group by default (a first-class, add-into-able container), or a
 *  caller-supplied scaffold; a bare leaf or `true`/`false` stays bare. Absence is `undefined`
 *  only: a `null` from a DB row is the caller's to normalize at its own boundary. */
export const asRoot = (cond: Condition | undefined, empty: Condition = { all: [] }): Condition =>
  cond === undefined ? empty : cond;

/**
 * Build the headless descriptor tree from a condition + the view it is authored in. The root is
 * whatever the condition is — a group, a field leaf, an array rule, or a `true`/`false` literal
 * leaf — never force-wrapped. Pure: every action computes the next condition and calls `commit`.
 */
export const buildRoot = (
  root: Condition | undefined,
  view: LensView,
  fields: BuilderField[],
  maxDepth: number,
  commit: (next: Condition) => void,
  opts: { decoration?: Decoration; surfaceOpts?: SurfaceOptions } = {},
): BuilderNode => {
  const normalized = asRoot(root ?? undefined);
  const surfaceOpts = surfaceOptionsWithLabels(opts.decoration?.labels, opts.surfaceOpts);
  const ctx: Ctx = {
    root: normalized,
    maxDepth,
    commit,
    view,
    decoration: opts.decoration,
    surfaceOpts,
    controlLabels: controlLabelsOf(surfaceOpts),
    schema: schemaOf(view.lens),
  };
  if (ctx.surfaceOpts.positive)
    ctx.positiveIssues = validateRule(stripMeta(normalized), {
      ...ctx.schema,
      positive: ctx.surfaceOpts.positive,
      ...(ctx.surfaceOpts.rowKey ? { rowKey: ctx.surfaceOpts.rowKey } : {}),
    }).errors;
  return clearSyntheticEmpty(
    root,
    buildNode({
      node: normalized,
      path: [],
      depth: 0,
      ctx,
      scope: { at: viewRoot(view), fields, decoration: opts.decoration, ancestors: [] },
    }),
  );
};
