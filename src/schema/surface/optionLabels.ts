// Prefer labels from the surface's `options` (json-rules folds a sourced field's
// value→label there); explicit `FieldDecor.values` overrides win (e.g. human
// labels for enum values, which json-rules surfaces as label === value).
export const mergeOptionLabels = (
  options: readonly { value: string; label?: string }[] | undefined,
  overrides: Record<string, string> | undefined,
): Record<string, string> | undefined => {
  const fromOptions = options?.reduce<Record<string, string>>((acc, o) => {
    if (o.label !== undefined && o.label !== o.value) acc[o.value] = o.label;
    return acc;
  }, {});
  const merged = { ...fromOptions, ...overrides };
  return Object.keys(merged).length ? merged : undefined;
};
