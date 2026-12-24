import type { Decoration, Facet } from './types';

/** The facets for a `mapName:modelName` scope — `map:Model` beats bare `Model`. */
export const modelFacets = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Facet[] =>
  decoration?.models?.[`${mapName}:${modelName}`] ?? decoration?.models?.[modelName] ?? [];

/** The decoration a nested scope matches against; `undefined` = no recognition there. */
export const scopedDecoration = (
  decoration: Decoration | undefined,
  mapName: string,
  modelName: string,
): Decoration | undefined => {
  const facets = modelFacets(decoration, mapName, modelName);
  if (!facets.length) return undefined;
  return { facets, models: decoration?.models, labels: decoration?.labels };
};
