import { type Condition, validateRule } from '@inixiative/json-rules';
import { toMerged } from 'es-toolkit';
import { stripMeta } from '../../core/decorate';
import { CONTROL_LABELS } from '../../schema/controlLabels';
import { type Decoration, surfaceOptionsWithLabels } from '../../schema/decoration';
import {
  type BuilderField,
  type LensView,
  ruleContextOf,
  type SurfaceOptions,
  viewRoot,
  withSourcedRelations,
} from '../../schema/surface';
import { buildNode } from './buildNode';
import type { Ctx } from './context';
import type { BuilderNode } from './nodeTypes';
import { warnOnlyWhenAuthored } from './warnOnlyWhenAuthored';

/** The root is the condition itself — never synthetically wrapped. Only an absent condition
 *  becomes `empty` — a blank group by default (a first-class, add-into-able container), or a
 *  caller-supplied scaffold; a bare leaf or `true`/`false` stays bare. Absence is `undefined`
 *  only: {@link buildRoot} reads a `null` from a DB row as absent, any other caller normalizes it. */
export const asRoot = (cond: Condition | undefined, empty: Condition = { all: [] }): Condition =>
  cond === undefined ? empty : cond;

/**
 * Build the headless descriptor tree from a condition + the view it is authored in. The root is
 * whatever the condition is — a group, a field leaf, an array rule, an `if`, or a `true`/`false`
 * literal leaf — never force-wrapped. Pure: every action computes the next condition and calls `commit`.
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
    surfaceOpts,
    controlLabels: toMerged(CONTROL_LABELS, surfaceOpts.controlLabels ?? {}),
    positiveIssues: surfaceOpts.positive
      ? validateRule(stripMeta(normalized), ruleContextOf(view.lens, surfaceOpts)).errors
      : undefined,
  };
  const at = viewRoot(view);
  return warnOnlyWhenAuthored(
    root,
    buildNode({
      node: normalized,
      path: [],
      depth: 0,
      ctx,
      scope: {
        at,
        fields: withSourcedRelations(at, fields, surfaceOpts),
        decoration: opts.decoration,
        ancestors: [],
      },
    }),
  );
};
