import { getLensRoot, relationTargetOf } from '@inixiative/json-rules';
import { type LensView, type ViewAt, type ViewVisit, viewAt, viewRoot, visitOf } from '../surface';

/** The visits the lens shows that can lead to a `models[...]` key's model; `throughList`
 *  marks one an array `condition` surface is built on — reached through a list relation.
 *  A branch whose model can't reach a wanted model on the schema at all is never walked
 *  (the lens shows a subset of the schema's relations). */
export const shownVisits = (
  view: LensView,
  keys: string[],
): { scope: ViewAt; visit: ViewVisit; throughList: boolean }[] => {
  const wanted = (mapName: string, model: string) =>
    keys.some((k) => k === model || k === `${mapName}:${model}`);
  // Reverse reachability over the schema: models some relation path leads from to a wanted one.
  const { maps } = getLensRoot(view.lens);
  const edges: [string, string][] = [];
  const reaches = new Set<string>();
  for (const [mapName, map] of Object.entries(maps))
    for (const [model, entry] of Object.entries(map.models)) {
      if (wanted(mapName, model)) reaches.add(`${mapName}:${model}`);
      for (const field of Object.values(entry.fields)) {
        const target = relationTargetOf(field, mapName);
        if (target) edges.push([`${mapName}:${model}`, `${target.mapName}:${target.modelName}`]);
      }
    }
  for (let grew = true; grew; ) {
    grew = false;
    for (const [from, to] of edges)
      if (reaches.has(to) && !reaches.has(from)) {
        reaches.add(from);
        grew = true;
      }
  }
  const out: { scope: ViewAt; visit: ViewVisit; throughList: boolean }[] = [];
  const walk = (scope: ViewAt, throughList: boolean) => {
    const visit = visitOf(scope);
    if (!visit || !reaches.has(`${visit.mapName}:${visit.model}`)) return;
    out.push({ scope, visit, throughList });
    for (const [name, entry] of Object.entries(visit.fields))
      if (relationTargetOf(entry, visit.mapName)) walk(viewAt(scope, name), entry.isList === true);
  };
  walk(viewRoot(view), false);
  return out;
};
