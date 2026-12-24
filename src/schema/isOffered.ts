/** Whether a field offers a value, or each of a list of them. `offered` holds its options, and is
 *  `undefined` where it takes any. Only text is held to them. */
export const isOffered = (value: unknown, offered: readonly string[] | undefined): boolean =>
  !offered || [value].flat().every((item) => typeof item !== 'string' || offered.includes(item));
