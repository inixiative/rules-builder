import { CONTROL_LABELS, type ControlLabels } from '../schema/controlLabels';
import type { PickOption } from './buildNodes';

/** Translations supply the labels. Only the declared table supplies selectable values. */
export const labelledOptions = <Table extends keyof ControlLabels>(
  labels: ControlLabels,
  table: Table,
): PickOption<keyof ControlLabels[Table] & string>[] => {
  const values = Object.keys(CONTROL_LABELS[table]) as (keyof ControlLabels[Table] & string)[];
  return values.map((value) => ({ value, label: labels[table][value] }));
};
