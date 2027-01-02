import type { PickOption } from './buildNodes/controls';

/** A picker's options, and the name a rule already has where none of `offered` is it: a select shows
 *  its first option for a value it does not have. */
export const withNamedOption = <T extends string = string>(
  options: PickOption<T>[],
  name: T | undefined,
  offered: PickOption<T>[] = options,
  label: string = name ?? '',
): PickOption<T>[] =>
  !name || offered.some(({ value }) => value === name)
    ? options
    : [...options, { value: name, label }];
