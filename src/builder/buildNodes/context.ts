import type { Condition, ValidationIssue } from '@inixiative/json-rules';
import type { ControlLabels } from '../../schema/controlLabels';
import type { Decoration } from '../../schema/decoration';
import type { SurfaceOptions } from '../../schema/surface';

export type Rec = Record<string, unknown>;

export type Ctx = {
  root: Condition;
  maxDepth: number;
  commit: (c: Condition) => void;
  decoration?: Decoration;
  surfaceOpts: SurfaceOptions;
  /** {@link CONTROL_LABELS} under the caller's `controlLabels`, merged once per build. */
  controlLabels: ControlLabels;
  /** Under `positive`: json-rules' refusals of the whole root, each at its path. A comparison
   *  is positive by what is conjoined with it (an `exists` beside a match, a row key beside a
   *  null check), so a leaf is judged in the rule, not alone. Absent inside an array rule's
   *  sub-builder, whose leaves are judged alone. */
  positiveIssues?: ValidationIssue[];
};
