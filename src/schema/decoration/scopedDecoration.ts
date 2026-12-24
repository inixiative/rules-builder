import { own } from '@inixiative/field-map';
import type { Decoration, Facet } from './types';

/** The key a model's own facets are under: `map:Model`, else `Model`. */
export const modelFacetsKey = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): string => {
  const key = `${mapName}:${modelName}`;
  return own(decoration?.models, key) ? key : modelName;
};

/** A model's own facets, by {@link modelFacetsKey}. */
export const modelFacets = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Facet[] => own(decoration?.models, modelFacetsKey(decoration, mapName, modelName)) ?? [];

/** The decoration with a model's own facets in place of the anchor's, for the elements of a list of
 *  it. */
export const scopedDecoration = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Decoration | undefined =>
  decoration && { ...decoration, facets: modelFacets(decoration, mapName, modelName) };

/** The decoration where no facet is offered: in a branch, a `filter` or an aggregate. The lists
 *  below still have their models' own. */
export const withoutFacets = (decoration: Decoration): Decoration => ({
  ...decoration,
  facets: [],
});
