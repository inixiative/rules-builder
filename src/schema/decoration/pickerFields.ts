import type { BuilderField } from '../surface';
import { isPreset } from './preset';
import type { Decoration } from './types';

/** The anchor's fields that a facet names whole, for a caller that draws its own picker: each is
 *  offered as the facet and not again as itself. */
export const consumedTopFields = (decoration: Decoration | undefined): Set<string> =>
  new Set(
    (decoration?.facets ?? []).flatMap((facet) => {
      const { path, where } = facet;
      return path && !where && !path.includes('.') && !isPreset(facet) ? path : [];
    }),
  );

/** What a picker offers: the facets, which lead, then every column none of them names whole. */
export const withFacetsFirst = (
  facets: BuilderField[],
  columns: BuilderField[],
): BuilderField[] => {
  const named = new Set(facets.filter((f) => f.selectable !== false).map((f) => f.name));
  return [...facets, ...columns.filter((f) => !named.has(f.name))];
};
