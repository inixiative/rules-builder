import type { BuilderField } from '../surface';
import type { Decoration } from './types';

/** Top-level fields a decoration consumes *wholesale* — a bare relation/field
 *  facet with no `where` and no deeper leaf — for a caller drawing its own picker;
 *  `where`/deep facets leave their origin intact. */
export const consumedTopFields = (decoration: Decoration | undefined): Set<string> => {
  const consumed = new Set<string>();
  for (const facet of decoration?.facets ?? [])
    if (facet.path && !facet.where && !facet.path.includes('.')) consumed.add(facet.path);
  return consumed;
};

/** What a picker offers: the facets, which lead, then every column none of them names whole. */
export const withFacetsFirst = (
  facets: BuilderField[],
  columns: BuilderField[],
): BuilderField[] => {
  const named = new Set(facets.filter((f) => f.selectable !== false).map((f) => f.name));
  return [...facets, ...columns.filter((f) => !named.has(f.name))];
};
