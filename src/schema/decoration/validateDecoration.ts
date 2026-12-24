import { relationTargetOf } from '@inixiative/json-rules';
import { groupBy } from 'es-toolkit';
import { type LensView, type ViewAt, viewAt, viewRoot, visitOf } from '../surface';
import { facetListViolations } from './facetListViolations';
import { labelViolations } from './labelViolations';
import { modelFacets } from './scopedDecoration';
import type { Decoration, Facet } from './types';

/** A visit the lens shows, and whether a list leads to it, which is where an array rule's condition
 *  is built and its model's facets are offered. */
type ShownVisit = { scope: ViewAt; mapName: string; model: string; isElements: boolean };

const shownVisits = (scope: ViewAt, isElements = false): ShownVisit[] => {
  const visit = visitOf(scope);
  if (!visit) return [];
  const { mapName, model, fields } = visit;
  const relations = Object.entries(fields).filter(([, entry]) => relationTargetOf(entry, mapName));
  return [
    { scope, mapName, model, isElements },
    ...relations.flatMap(([name, { isList }]) => shownVisits(viewAt(scope, name), isList)),
  ];
};

/** What is wrong with a model's facets at any scope that offers them, said once for all of them. */
const modelFacetViolations = (
  visits: ShownVisit[],
  decoration: Decoration,
  [key, facets]: [string, Facet[]],
): string[] => {
  const bound = visits.filter(
    ({ mapName, model }) => modelFacets(decoration, mapName, model) === facets,
  );
  if (!bound.length) return [`models['${key}'] does not bind to any model in the lens`];
  const offered = bound.filter(({ isElements }) => isElements);
  if (!offered.length)
    return [
      `models['${key}'] is never an element scope — no list relation the lens turns on reaches it`,
    ];
  const found = offered.flatMap(({ scope, mapName, model }) =>
    facetListViolations(scope, facets).map((message) => ({
      message,
      mapName,
      model,
      at: scope.at,
    })),
  );
  return Object.entries(groupBy(found, ({ message }) => message)).map(([message, same]) => {
    const [{ mapName, model }] = same;
    const paths = same.map(({ at }) => at).join(', ');
    return `models['${key}'] @ ${mapName}:${model} (${paths}): ${message}`;
  });
};

/**
 * What is wrong with a decoration, in words; none for a valid one. Facets are read at the visits
 * the lens shows, and presets against the lens itself. Two facets that could both claim one saved
 * rule are the case to avoid: the rule would come back under a name its author did not pick.
 */
export const validateDecoration = (view: LensView, decoration: Decoration): string[] => {
  const root = viewRoot(view);
  const models = Object.entries(decoration.models ?? {});
  const visits = models.length ? shownVisits(root) : [];
  return [
    ...facetListViolations(root, decoration.facets),
    ...labelViolations(view, decoration.labels),
    ...models.flatMap((entry) => modelFacetViolations(visits, decoration, entry)),
  ];
};
