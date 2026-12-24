import {
  createLens,
  type ModelNarrowing,
  type NarrowingDefaults,
  relationTargetOf,
} from '@inixiative/json-rules';
import { layersOf, type RuleBuilderSource } from './source';

// `node` with every relation `spelled` names turned on beneath it, hop by hop, and nothing else
// of `spelled` (its picks, omits and clamps stay in its own layer).
const turnOn = (node: ModelNarrowing, spelled: ModelNarrowing['relations']): ModelNarrowing => {
  if (!spelled || Object.keys(spelled).length === 0) return node;
  const relations: Record<string, ModelNarrowing> = { ...node.relations };
  for (const [name, child] of Object.entries(spelled))
    relations[name] = turnOn(relations[name] ?? {}, child.relations);
  return { ...node, relations };
};

/**
 * The source with every relation turned on in its first layer, merged over what that layer
 * already says: every model's relations at the model defaults — json-rules grows them as a
 * tree from the anchor and each spelled path, each model at its nearest reach — and the
 * anchor's own relations spelled at the root, so the record's every relation is on there (a
 * self-relation included, which the tree would not reach again). Every path a later layer
 * spells under `root.relations` is spelled under the first layer's too, so a later layer can
 * restate a hop past the tree's reach. The posture of a raw record, and of a first-layer grant;
 * later layers still narrow it.
 */
export const withAllRelations = (source: RuleBuilderSource): RuleBuilderSource => {
  const base = createLens({
    maps: source.maps,
    bridges: source.bridges,
    mapName: source.mapName,
    model: source.model,
  });
  const [first = {}, ...rest] = layersOf(source.narrowing);
  const anchor: Record<string, ModelNarrowing> = {};
  for (const [name, entry] of Object.entries(
    base.maps[source.mapName]?.models[source.model]?.fields ?? {},
  ))
    if (relationTargetOf(entry, source.mapName)) anchor[name] = {};
  const mapDefaults: Record<string, NarrowingDefaults> = { ...first.mapDefaults };
  for (const [mapName, map] of Object.entries(base.maps))
    for (const [modelName, model] of Object.entries(map.models)) {
      const relations: Record<string, ModelNarrowing> = {};
      for (const [name, entry] of Object.entries(model.fields))
        if (relationTargetOf(entry, mapName)) relations[name] = {};
      if (Object.keys(relations).length === 0) continue;
      const defaults = mapDefaults[mapName] ?? {};
      const own = defaults.models?.[modelName] ?? {};
      mapDefaults[mapName] = {
        ...defaults,
        models: {
          ...defaults.models,
          [modelName]: { ...own, relations: { ...relations, ...own.relations } },
        },
      };
    }
  const root = rest.reduce((node, later) => turnOn(node, later.root?.relations), {
    ...first.root,
    relations: { ...anchor, ...first.root?.relations },
  } as ModelNarrowing);
  const layer = { ...first, root, mapDefaults };
  return { ...source, narrowing: rest.length ? [layer, ...rest] : layer };
};
