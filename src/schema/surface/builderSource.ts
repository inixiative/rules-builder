import {
  getLensRoot,
  type Lens,
  type LensNarrowing,
  type ModelNarrowing,
  type PathProjection,
  type ProjectLensOptions,
  projectLens,
} from '@inixiative/json-rules';
import type { RuleBuilderSource } from './source';

/** A {@link RuleBuilderSource} read off a lens by {@link builderSource}: one parent-less
 *  layer, its `root` spelling each path the lens shows. */
export type LensBuilderSource = Omit<RuleBuilderSource, 'narrowing' | 'bridges'> & {
  narrowing: { root: ModelNarrowing };
};

// What the projection shows at `path`, spelled as a narrowing node: its columns as picks, an
// enum's values as enumPicks, and each relation shown there as a child node. Bridges are left off.
const shownNode = (projection: PathProjection, path: string): ModelNarrowing => {
  const picks: string[] = [];
  const enumPicks: Record<string, readonly string[]> = {};
  const relations: Record<string, ModelNarrowing> = {};
  for (const [name, entry] of Object.entries(projection[path]?.fields ?? {})) {
    if (entry.kind === 'object') {
      const child = `${path}.${name}`;
      if (projection[child]) relations[name] = shownNode(projection, child);
      continue;
    }
    if (entry.kind === 'bridge') continue;
    picks.push(name);
    if (entry.kind === 'enum' && entry.values) enumPicks[name] = entry.values;
  }
  return {
    picks,
    ...(Object.keys(enumPicks).length ? { enumPicks } : {}),
    ...(Object.keys(relations).length ? { relations } : {}),
  };
};

/**
 * The serializable source a builder authors against, read off a lens path by path: the lens's
 * model-keyed surface (`projectLens(…, { by: 'model' })`, `sourceValues` folded onto it) and one
 * layer whose `root` spells, at each path the lens shows, exactly the columns, enum values and
 * relations it shows there. Composed ({@link composeNarrowed}), it gates each path as the lens
 * does: a column one path shows is not offered at another visit of the same model. It ships no
 * clamp — no `where` reaches the client — and no bridge.
 */
export const builderSource = (
  lens: Lens | LensNarrowing,
  options: ProjectLensOptions = {},
): LensBuilderSource => {
  const { maps, mapName, model } = projectLens(lens, { ...options, by: 'model' });
  return {
    maps,
    mapName,
    model,
    narrowing: { root: shownNode(projectLens(lens, options), getLensRoot(lens).model) },
  };
};
