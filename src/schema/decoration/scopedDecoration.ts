import type { Decoration, Facet } from './types';

/** A model's own facets: those under `map:Model`, else those under `Model`. */
export const modelFacets = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Facet[] =>
  decoration?.models?.[`${mapName}:${modelName}`] ?? decoration?.models?.[modelName] ?? [];

/** The decoration with a model's own facets in place of the anchor's, for the elements of a list of
 *  it. `undefined` where it has none. */
export const scopedDecoration = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Decoration | undefined => {
  const facets = modelFacets(decoration, mapName, modelName);
  return facets.length ? { ...decoration, facets } : undefined;
};
