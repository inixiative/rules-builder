import { differenceBy } from 'es-toolkit';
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

/** What a picker offers: the facets, which lead, then every field none of them names whole. */
export const withFacetsFirst = (
  facetFields: BuilderField[],
  fields: BuilderField[],
): BuilderField[] => {
  const offered = facetFields.filter(({ selectable }) => selectable !== false);
  return [...facetFields, ...differenceBy(fields, offered, ({ name }) => name)];
};
