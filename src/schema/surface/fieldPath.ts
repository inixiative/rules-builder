import type { FieldMapEntry } from '@inixiative/json-rules';
import type { ViewAt } from './view';

export type FieldPathHop = {
  /** The scope this hop reads from. */
  scope: ViewAt;
  mapName: string;
  model: string;
  field: string;
  /** Canonical dotted path from the lens anchor (`'orders'`, `'orders.account'`, `'orders.account.name'`). */
  anchorPath: string;
  entry: FieldMapEntry;
  /** Relation target for relation/bridge hops; absent for scalar/enum/Json columns. */
  relation?: { mapName: string; modelName: string };
  /** Display label for this hop on its own (`undefined` when undecorated). May differ from
   *  `FieldPathSpan.label` when a longer leaf-first span compacts this hop with a later one. */
  label?: string;
  icon?: string;
};

export type FieldPathSpan = {
  /** The hop(s) covered by this compacted breadcrumb unit (1 hop normally, 2+ when a multi-hop key compacted them). */
  hops: readonly FieldPathHop[];
  /** Display label for this span, or `undefined` when undecorated (always 1 hop when undecorated). */
  label?: string;
  icon?: string;
};

export type FieldPathDescription = {
  /** Resolved individual hops starting from `scope` along `path`. Each hop carries its canonical `anchorPath`. */
  hops: readonly FieldPathHop[];
  /** Right-to-left (leaf-first) compacted spans covering `hops`. */
  spans: readonly FieldPathSpan[];
  /** Tail segments below a `Json` column (`[]` for non-Json paths or a bare Json column). */
  jsonSubPath: readonly string[];
  /** Compacted breadcrumb labels: each span's `label ?? span.hops[0].field`, followed by `jsonSubPath`. */
  labels: readonly string[];
};
