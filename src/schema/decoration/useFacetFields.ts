import { useEffect, useMemo } from 'react';
import { type BuilderField, type LensView, type SurfaceOptions, viewRoot } from '../surface';
import { describeFacets } from './describeFacets';
import type { Decoration } from './types';
import { validateDecoration } from './validateDecoration';

/** Memoized hook form of {@link describeFacets} at the view's anchor. In dev, surfaces
 *  {@link validateDecoration} violations as a `console.warn` so the collision-free
 *  invariant is enforced by the API, not just the docs. */
export const useFacetFields = (
  view: LensView,
  decoration: Decoration | undefined,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: depend on option fields, not opts identity, so inline literals don't re-run the walk
  const fields = useMemo(
    () => (decoration ? describeFacets(viewRoot(view), decoration, opts) : []),
    [view, decoration, opts.targets, opts.positive, opts.labels],
  );
  useEffect(() => {
    if (!decoration || process.env.NODE_ENV === 'production') return;
    const violations = validateDecoration(view, decoration);
    if (violations.length)
      console.warn(`[rules-builder] invalid Decoration:\n- ${violations.join('\n- ')}`);
  }, [view, decoration]);
  return fields;
};
