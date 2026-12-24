import { own } from '@inixiative/field-map';
import {
  createLens,
  type LensModelEntry,
  type ModelNarrowing,
  relationTargetOf,
} from '@inixiative/json-rules';
import { isEmptyObject, mapValues, pickBy } from 'es-toolkit';
import { layersOf, type RuleBuilderSource } from './source';

/** Each relation of a model, bridges included, turned on with nothing more said of it. */
const everyRelationOf = (
  model: LensModelEntry | undefined,
  mapName: string,
): Record<string, ModelNarrowing> =>
  mapValues(
    pickBy(model?.fields ?? {}, (entry) => relationTargetOf(entry, mapName) !== null),
    () => ({}),
  );

// `node` with every relation `spelled` names turned on beneath it, hop by hop, and nothing else
// of `spelled` (its picks, omits and clamps stay in its own layer).
const turnOn = (node: ModelNarrowing, spelled: ModelNarrowing['relations']): ModelNarrowing => {
  if (!spelled || Object.keys(spelled).length === 0) return node;
  const relations: Record<string, ModelNarrowing> = { ...node.relations };
  for (const [name, child] of Object.entries(spelled))
    relations[name] = turnOn(own(relations, name) ?? {}, child.relations);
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
  const { maps, mapName, model } = createLens(source);
  const [first = {}, ...rest] = layersOf(source.narrowing);
  const mapDefaults = { ...first.mapDefaults };
  for (const [name, { models }] of Object.entries(maps))
    for (const [modelName, entry] of Object.entries(models)) {
      const relations = everyRelationOf(entry, name);
      if (isEmptyObject(relations)) continue;
      const defaults = mapDefaults[name];
      const stated = defaults?.models?.[modelName];
      mapDefaults[name] = {
        ...defaults,
        models: {
          ...defaults?.models,
          [modelName]: { ...stated, relations: { ...relations, ...stated?.relations } },
        },
      };
    }
  const root = rest.reduce<ModelNarrowing>((node, later) => turnOn(node, later.root?.relations), {
    ...first.root,
    relations: {
      ...everyRelationOf(maps[mapName]?.models[model], mapName),
      ...first.root?.relations,
    },
  });
  const layer = { ...first, root, mapDefaults };
  return { ...source, narrowing: rest.length ? [layer, ...rest] : layer };
};
