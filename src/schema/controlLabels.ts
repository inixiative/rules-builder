/** The default English label of every choice a builder control offers besides operators and
 *  aggregate modes: a group's match, a value's mode, a date's form, a relative date's reference
 *  and units, a window's sort direction, a literal leaf and a boolean value. Override any of them
 *  through `SurfaceOptions.controlLabels` (e.g. to translate). */
export const CONTROL_LABELS = {
  groupOperator: { all: 'All of', any: 'Any of' },
  valueMode: { value: 'a value', path: 'another field', bind: 'a binding' },
  dateForm: { fixed: 'a date', relative: 'relative' },
  dateReference: { ago: 'the past', ahead: 'the coming', this: 'this', last: 'last', next: 'next' },
  rollingUnit: {
    years: 'years',
    quarters: 'quarters',
    months: 'months',
    weeks: 'weeks',
    days: 'days',
    hours: 'hours',
    minutes: 'minutes',
    seconds: 'seconds',
  },
  periodUnit: {
    year: 'year',
    quarter: 'quarter',
    month: 'month',
    week: 'week',
    isoWeek: 'ISO week',
    day: 'day',
    hour: 'hour',
    minute: 'minute',
    second: 'second',
  },
  sortDirection: { asc: 'ascending', desc: 'descending' },
  literal: { true: 'Always', false: 'Never' },
  boolean: { true: 'true', false: 'false' },
  valueShape: {
    literal: 'a value',
    field: 'a field',
    bind: 'a binding',
    aggregate: 'an aggregate',
    if: 'if / then',
    list: 'a list',
  },
  literalKind: {
    string: 'text',
    number: 'number',
    boolean: 'true / false',
    date: 'a date',
    null: 'nothing',
  },
  categorizationMatch: {
    first: 'first case that holds',
    all: 'every case that holds',
  },
  aggregateColumn: {
    rows: 'all rows',
  },
} as const;

export type ControlLabels = {
  [Table in keyof typeof CONTROL_LABELS]: Record<keyof (typeof CONTROL_LABELS)[Table], string>;
};
