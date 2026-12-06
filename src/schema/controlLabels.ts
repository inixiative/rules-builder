/** The default English label of every choice a builder control offers besides operators and
 *  aggregate modes: a group's match, a value's mode, a date's kind and window anchor, a window's
 *  sort direction, a literal leaf and a boolean value. Override any of them through
 *  `SurfaceOptions.controlLabels` (e.g. to translate). */
export const CONTROL_LABELS = {
  groupOperator: { all: 'All of', any: 'Any of' },
  valueMode: { value: 'a value', path: 'another field', bind: 'a binding' },
  dateKind: { fixed: 'a date', relative: 'relative' },
  dateAnchor: { ago: 'the past', ahead: 'the coming', this: 'this', last: 'last', next: 'next' },
  sortDirection: { asc: 'ascending', desc: 'descending' },
  literal: { true: 'Always', false: 'Never' },
  boolean: { true: 'true', false: 'false' },
} as const;

export type ControlLabels = {
  [Table in keyof typeof CONTROL_LABELS]: Record<keyof (typeof CONTROL_LABELS)[Table], string>;
};
