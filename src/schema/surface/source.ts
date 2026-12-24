import type { Bridge, LensFieldMap, LensNarrowing, SourceValues } from '@inixiative/json-rules';

export type RuleBuilderSource = {
  maps: Record<string, LensFieldMap>;
  bridges?: Bridge[];
  mapName: string;
  model: string;
  // Parent-less: the builder attaches the composed lens as the parent, so callers
  // pass only serializable narrowing data (no in-memory object graph). A list is a
  // chain, outermost first, each layer narrowing the one before. `sources` on the
  // narrowing's models declare table-backed option sets; their fetched values arrive
  // separately via `resolve(..., { sourceValues })`. The first layer is the first
  // narrowing over the base lens, so it is what turns relations on (`root.relations`,
  // `mapDefaults…models.M.relations`) — without it a rule reads the anchor's columns only.
  narrowing?: NarrowingLayer | readonly NarrowingLayer[];
};

/** One parent-less layer of a {@link RuleBuilderSource}'s narrowing. */
export type NarrowingLayer = Omit<LensNarrowing, 'parent'>;

export const layersOf = (narrowing: RuleBuilderSource['narrowing']): readonly NarrowingLayer[] =>
  narrowing === undefined
    ? []
    : Array.isArray(narrowing)
      ? narrowing
      : [narrowing as NarrowingLayer];

export type ResolveOptions = { sourceValues?: readonly SourceValues[] };
