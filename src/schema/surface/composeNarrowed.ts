import { createLens, type Lens, type LensNarrowing } from '@inixiative/json-rules';
import { layersOf, type RuleBuilderSource } from './source';

/** Compose a serializable source into its narrowed lens — the gate. */
export const composeNarrowed = (source: RuleBuilderSource): Lens | LensNarrowing => {
  const lens = createLens({
    maps: source.maps,
    bridges: source.bridges,
    mapName: source.mapName,
    model: source.model,
  });
  return layersOf(source.narrowing).reduce<Lens | LensNarrowing>(
    (parent, layer) => ({ parent, ...layer }),
    lens,
  );
};
