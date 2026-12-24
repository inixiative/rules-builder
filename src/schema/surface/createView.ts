import { getLensRoot, type Lens, type LensNarrowing, lensVisit } from '@inixiative/json-rules';
import { CANONICAL_DOTTED_PATH } from './pathSyntax';
import type { ResolveOptions } from './source';
import type { LensView, ViewVisit } from './view';

/** A view over a lens or narrowing: each visit resolved on demand by json-rules' `lensVisit`
 *  (the gate's own rules, nothing enumerated) and kept. `sourceValues` attach each sourced
 *  field's fetched options at its path. */
export const createView = (lens: Lens | LensNarrowing, opts: ResolveOptions = {}): LensView => {
  const { mapName, model } = getLensRoot(lens);
  const visits = new Map<string, ViewVisit | undefined>();
  const visit = (at: string): ViewVisit | undefined => {
    if (visits.has(at)) return visits.get(at);
    let shown: ReturnType<typeof lensVisit> = null;
    if (at === model) {
      shown = lensVisit(lens, '', { sourceValues: opts.sourceValues });
    } else if (at.startsWith(`${model}.`)) {
      const relationPath = at.slice(model.length + 1);
      if (CANONICAL_DOTTED_PATH.test(relationPath))
        shown = lensVisit(lens, relationPath, { sourceValues: opts.sourceValues });
    }
    const out = shown
      ? { mapName: shown.mapName, model: shown.model, fields: shown.fields }
      : undefined;
    visits.set(at, out);
    return out;
  };
  return { lens, mapName, model, visit };
};
