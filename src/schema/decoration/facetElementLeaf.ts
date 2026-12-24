import { type BuilderField, operatorsForKind, type SurfaceOptions, type ViewAt } from '../surface';
import { columnAt } from './columnAt';
import { type CollectionResolved, resolveFacet } from './facetPath';
import type { Facet } from './types';

/** The column a collection facet's rows compare, as the facet's `kind` has it. */
export const elementColumn = (
  { kind }: Facet,
  { targetAt, elementLeaf }: CollectionResolved,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  const column = elementLeaf ? columnAt(targetAt, elementLeaf, opts) : undefined;
  if (!column || !kind) return column;
  const operators = operatorsForKind(kind, opts.targets, opts.positive && 'strict');
  return { ...column, kind, operators };
};

/** A collection facet's {@link elementColumn}, for a path over one list. */
export const facetElementLeaf = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): BuilderField | undefined => {
  const resolved = resolveFacet(scope, facet);
  if (resolved?.kind !== 'collection' || resolved.inner) return undefined;
  return elementColumn(facet, resolved, opts);
};
