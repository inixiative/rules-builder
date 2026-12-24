import { own } from '@inixiative/field-map';
import { isOffered } from '../../schema/isOffered';
import type { BuilderField } from '../../schema/surface';
import { buildValueInputControl } from '../buildValueInputControl';
import type { Ctx } from './context';
import type { AggregateControl, PickOption, ValueControl } from './controls';

/** The constrained set a field's value is picked from: its sourced options, else its enum. */
export const valueOptionsOf = (field: BuilderField | undefined): PickOption[] | undefined =>
  field?.options
    ? field.options.map((o) => ({
        value: o.value,
        label: own(field.enumLabels, o.value) ?? o.label ?? o.value,
        groups: o.groups,
      }))
    : field?.enumValues?.map((v) => ({ value: v, label: own(field.enumLabels, v) ?? v }));

/** What a leaf's value and an aggregate's threshold have in common. */
export const sharedValueControl = (
  value: Pick<ValueControl, 'current' | 'shape' | 'kind' | 'options' | 'set'>,
  ctx: Ctx,
): AggregateControl['value'] => ({
  ...value,
  valid: isOffered(
    value.current,
    value.options?.map((option) => option.value),
  ),
  ...buildValueInputControl({ ...value, labels: ctx.controlLabels }),
});
