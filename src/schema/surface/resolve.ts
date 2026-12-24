import { composeNarrowed } from './composeNarrowed';
import { createView } from './createView';
import type { ResolveOptions, RuleBuilderSource } from './source';
import type { LensView } from './view';

/**
 * Resolve a serializable source (+ optional fetched `sourceValues`) to the view the builder
 * reads: the narrowed lens (the gate) and its path projection, each sourced field's fetched
 * options attached at its own path. The gate knows no fetched set — a node's value is held
 * to the fetched options of the visit it sits on by the builder (`value.valid`, folded into
 * `valid`), since json-rules takes no per-path `sourceValues` on the gate.
 */
export const resolve = (source: RuleBuilderSource, opts: ResolveOptions = {}): LensView =>
  createView(composeNarrowed(source), opts);
