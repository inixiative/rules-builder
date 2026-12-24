import type { Condition, ValidationIssue } from '@inixiative/json-rules';
import { CONTROL_LABELS, type ControlLabels } from '../../schema/controlLabels';
import type { Decoration } from '../../schema/decoration';
import { OPERATOR_LABELS } from '../../schema/operatorLabels';
import type { LensView, SurfaceOptions, schemaOf } from '../../schema/surface';

export type Rec = Record<string, unknown>;

export const controlLabelsOf = (surfaceOpts: SurfaceOptions): ControlLabels => {
  const overrides = surfaceOpts.controlLabels ?? {};
  return {
    groupOperator: { ...CONTROL_LABELS.groupOperator, ...overrides.groupOperator },
    valueMode: { ...CONTROL_LABELS.valueMode, ...overrides.valueMode },
    dateForm: { ...CONTROL_LABELS.dateForm, ...overrides.dateForm },
    dateReference: { ...CONTROL_LABELS.dateReference, ...overrides.dateReference },
    rollingUnit: { ...CONTROL_LABELS.rollingUnit, ...overrides.rollingUnit },
    periodUnit: { ...CONTROL_LABELS.periodUnit, ...overrides.periodUnit },
    sortDirection: { ...CONTROL_LABELS.sortDirection, ...overrides.sortDirection },
    literal: { ...CONTROL_LABELS.literal, ...overrides.literal },
    boolean: { ...CONTROL_LABELS.boolean, ...overrides.boolean },
  };
};

export const operatorLabel = (operator: string, ctx: Ctx): string =>
  ctx.surfaceOpts.operatorLabels?.[operator as keyof typeof OPERATOR_LABELS] ??
  OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ??
  operator;
export type Ctx = {
  root: Condition;
  maxDepth: number;
  commit: (c: Condition) => void;
  /** The view, constant across the tree: every node is gated in situ against its
   *  narrowed lens (`view.lens`), never against a projected surface. */
  view: LensView;
  decoration?: Decoration;
  surfaceOpts: SurfaceOptions;
  /** {@link CONTROL_LABELS} under the caller's `controlLabels`, merged once per build. */
  controlLabels: ControlLabels;
  /** The schema `validateRule` compiles each target against — the lens root. */
  schema: ReturnType<typeof schemaOf>;
  /** Under `positive`: json-rules' refusals of the whole root, each at its path. A comparison
   *  is positive by what is conjoined with it (an `exists` beside a match, a row key beside a
   *  null check), so a leaf is judged in the rule, not alone. Absent inside an array rule's
   *  sub-builder, whose leaves are judged alone. */
  positiveIssues?: ValidationIssue[];
};
