import type { ValueAggregateMode } from '@inixiative/json-rules';

/** The default English label of every aggregate mode a builder offers. */
export const AGGREGATE_MODE_LABELS = {
  sum: 'total',
  avg: 'average',
  count: 'count',
  min: 'minimum',
  max: 'maximum',
  distinct: 'distinct values',
  pick: 'value',
} as const satisfies Record<ValueAggregateMode, string>;
