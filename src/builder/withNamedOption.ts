import type { PickOption } from './buildNodes/controls';

/** A picker's options, and the name a rule already has where none of `offered` is it, under `label`
 *  where it has one: a select shows its first option for a value it does not have. */
export const withNamedOption = (
  options: PickOption[],
  name: string | undefined,
  offered = options,
  label?: string,
): PickOption[] =>
  !name || offered.some(({ value }) => value === name)
    ? options
    : [...options, { value: name, label: label ?? name }];
