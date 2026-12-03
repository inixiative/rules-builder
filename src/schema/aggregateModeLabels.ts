import type { AggregateMode } from '@inixiative/json-rules';

/** The default English label of every aggregate mode a builder offers. */
export const AGGREGATE_MODE_LABELS = {
  sum: 'total',
  avg: 'average',
  pick: 'value',
} as const satisfies Record<AggregateMode, string>;
