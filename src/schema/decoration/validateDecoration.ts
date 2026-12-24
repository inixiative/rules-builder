import { fieldOf, modelOf, own } from '@inixiative/field-map';
import { getLensRoot, relationTargetOf } from '@inixiative/json-rules';
import { describeFieldPath, type LensView, viewRoot } from '../surface';
import { shownVisits } from './shownVisits';
import type { Decoration } from './types';
import { validateFacetList } from './validateFacetList';

/**
 * Reject a decoration whose facets could collide on rehydration, whose `labels.paths`
 * name paths the lens doesn't show, or whose `labels.models` keys name unknown field
 * chains (or attach `values` to a 0-hop model key). Returns human-readable violations
 * (empty = valid): unresolvable or non-canonical paths, duplicate ids, a `defaultWhere`
 * whose length isn't the path's array-traversal count, and — the important one — two facets
 * on the same target whose fixed `where`s are not prefix-free (a rule authored under the
 * specific one would also match the general one). Facets resolve against the visits the
 * lens shows, and presets are gated in situ against the narrowed lens (`view.lens`).
 */
export const validateDecoration = (view: LensView, decoration: Decoration): string[] => {
  const root = viewRoot(view);
  const violations = validateFacetList(root, decoration.facets, '');
  for (const pathKey of Object.keys(decoration.labels?.paths ?? {})) {
    const described = describeFieldPath(root, pathKey);
    if (!described) {
      violations.push(`labels.paths['${pathKey}'] does not resolve against the lens`);
    } else if (described.jsonSubPath.length > 0) {
      violations.push(
        `labels.paths['${pathKey}'] points below a Json column ('${described.hops.at(-1)?.field}') — decorate the column instead`,
      );
    } else if (described.hops.at(-1)?.anchorPath !== pathKey) {
      violations.push(
        `labels.paths['${pathKey}'] is not in canonical dotted form ('${described.hops.at(-1)?.anchorPath}')`,
      );
    }
  }
  const { maps } = getLensRoot(view.lens);
  for (const [modelKey, decor] of Object.entries(decoration.labels?.models ?? {})) {
    const dot = modelKey.indexOf('.');
    const head = dot < 0 ? modelKey : modelKey.slice(0, dot);
    const colon = head.indexOf(':');
    const explicitMap = colon < 0 ? undefined : head.slice(0, colon);
    const modelName = colon < 0 ? head : head.slice(colon + 1);
    const suffix = dot < 0 ? [] : modelKey.slice(dot + 1).split('.');
    if (dot < 0) {
      if (decor?.values && Object.keys(decor.values).length > 0)
        violations.push(
          `labels.models['${modelKey}'] sets 'values' on a 0-hop model key — put 'values' on a field key instead`,
        );
      continue;
    }
    const candidateMaps = explicitMap
      ? own(maps, explicitMap)
        ? [explicitMap]
        : []
      : Object.keys(maps).filter((m) => modelOf(own(maps, m), modelName) !== undefined);
    if (candidateMaps.length === 0) continue;
    const validOnAny = candidateMaps.some((startMap) => {
      let curMap = startMap;
      let curModel = modelName;
      for (let i = 0; i < suffix.length; i++) {
        const segment = suffix[i];
        if (!segment) return false;
        const entry = fieldOf(own(maps, curMap), curModel, segment);
        if (!entry) return false;
        if (i < suffix.length - 1) {
          const target = relationTargetOf(entry, curMap);
          if (!target) return false;
          curMap = target.mapName;
          curModel = target.modelName;
        }
      }
      return true;
    });
    if (!validOnAny) {
      violations.push(
        `labels.models['${modelKey}'] does not match a field chain on model '${head}'`,
      );
    }
  }
  // models[...] lists validate at every element scope the runtime builds them in: each
  // visit of the model the lens reaches through a list relation.
  const models = Object.keys(decoration.models ?? {});
  const visits = models.length ? shownVisits(view, models) : [];
  for (const [scopeKey, facets] of Object.entries(decoration.models ?? {})) {
    const [mapPart, modelPart] = scopeKey.includes(':')
      ? scopeKey.split(':', 2)
      : [undefined, scopeKey];
    const matching = visits.filter(
      ({ visit }) =>
        visit.model === modelPart && (mapPart === undefined || visit.mapName === mapPart),
    );
    const bound = matching.filter((v) => v.throughList);
    if (!matching.length) {
      violations.push(`models['${scopeKey}'] does not bind to any model in the lens`);
      continue;
    }
    if (!bound.length) {
      violations.push(
        `models['${scopeKey}'] is never an element scope — no list relation the lens turns on reaches it`,
      );
      continue;
    }
    // One violation per message, naming every visit it holds at.
    const byMessage = new Map<string, { model: string; paths: string[] }>();
    for (const { scope, visit } of bound)
      for (const message of validateFacetList(scope, facets, '')) {
        const entry = byMessage.get(message) ?? {
          model: `${visit.mapName}:${visit.model}`,
          paths: [],
        };
        entry.paths.push(scope.at);
        byMessage.set(message, entry);
      }
    for (const [message, { model, paths }] of byMessage)
      violations.push(`models['${scopeKey}'] @ ${model} (${paths.join(', ')}): ${message}`);
  }
  return violations;
};
