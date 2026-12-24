import { getLensRoot, type Lens, type LensNarrowing, lensVisit } from '@inixiative/json-rules';
import { memoize, pick } from 'es-toolkit';
import type { ResolveOptions } from './source';
import type { LensView, ViewVisit } from './view';

// Canonical dotted relation path (no brackets, no leading/trailing/double dots).
const CANONICAL_DOTTED_PATH = /^[^.[\]]+(?:\.[^.[\]]+)*$/;

/** A view over a lens or narrowing: each visit resolved on demand by json-rules' `lensVisit`
 *  (the gate's own rules, nothing enumerated) and kept. `sourceValues` attach each sourced
 *  field's fetched options at its path. */
export const createView = (lens: Lens | LensNarrowing, opts: ResolveOptions = {}): LensView => {
  const { mapName, model } = getLensRoot(lens);
  const visit = memoize((at: string): ViewVisit | undefined => {
    const relationPath = at.slice(model.length + 1);
    const isBelowAnchor = at.startsWith(`${model}.`) && CANONICAL_DOTTED_PATH.test(relationPath);
    if (at !== model && !isBelowAnchor) return undefined;
    const shown = lensVisit(lens, relationPath, opts);
    return shown ? pick(shown, ['mapName', 'model', 'fields']) : undefined;
  });
  return { lens, mapName, model, visit };
};
