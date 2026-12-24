import { intersection } from 'es-toolkit';
import { type BuilderField, operatorsForKind, type SurfaceOptions, type ViewAt } from '../surface';
import { builderFieldAt } from './builderFieldAt';
import { type CollectionResolved, resolveFacet } from './facetPath';
import type { Facet } from './types';

/** The column a collection facet's rows compare, as the facet's `kind` has it: with the operators of
 *  that kind the stored column takes too. A `Json` column takes them all, since the lens holds what is
 *  in it to no kind. */
export const elementColumn = (
  { kind }: Facet,
  { targetAt, elementLeaf }: CollectionResolved,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  const column = elementLeaf ? builderFieldAt(targetAt, elementLeaf, opts) : undefined;
  if (!column || !kind) return column;
  const ofKind = operatorsForKind(kind, opts.targets, opts.positive && 'strict');
  if (column.kind === 'Json') return { ...column, kind, operators: ofKind };
  const operators = {
    field: intersection(ofKind.field, column.operators.field),
    date: intersection(ofKind.date, column.operators.date),
    array: intersection(ofKind.array, column.operators.array),
  };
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
