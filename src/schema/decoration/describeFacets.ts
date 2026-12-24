import type { Condition } from '@inixiative/json-rules';
import { differenceBy, partition, uniqBy } from 'es-toolkit';
import type { Decor, DecorationLabels } from '../decor';
import { type BuilderField, describeFieldPath, type SurfaceOptions, type ViewAt } from '../surface';
import { builderFieldAt } from './builderFieldAt';
import { facetId } from './facetId';
import { type CollectionResolved, resolvePath } from './facetPath';
import { branchSeed, collectionSeed } from './facetSeed';
import { isPreset, presetSeed } from './preset';
import type { Decoration, Facet } from './types';

/** Attach `labels` onto `opts` when `opts.labels` is unset. */
export const surfaceOptionsWithLabels = (
  labels: DecorationLabels | undefined,
  opts: SurfaceOptions = {},
): SurfaceOptions => (opts.labels || !labels ? opts : { ...opts, labels });

/** A picker entry that inserts its `seed` whole, and so offers no operators. */
const seedField = (
  facet: Facet,
  seed: Condition,
  name: string,
  labelled?: Decor,
): BuilderField => ({
  name: facetId(facet),
  label: facet.label ?? labelled?.label ?? name,
  icon: facet.icon ?? labelled?.icon,
  kind: 'String',
  isList: false,
  isBridge: false,
  operators: { field: [], date: [], array: [] },
  seed,
});

/** The entry of a collection facet, and a field no picker offers for the list its rule is over,
 *  which that rule's `field` resolves by. A facet that is the whole list is that field itself. */
const collectionFields = (
  scope: ViewAt,
  facet: Facet,
  resolved: CollectionResolved,
  opts: SurfaceOptions,
): BuilderField[] => {
  const { listField, listPath, elementLeaf } = resolved;
  const list = builderFieldAt(scope, listPath, opts);
  const whole = facetId(facet) === listPath ? list : undefined;
  const seed = collectionSeed(facet, resolved, opts);
  const entry: BuilderField = {
    ...seedField(facet, seed, elementLeaf ?? listField, whole),
    kind: facet.kind ?? 'String',
    isList: true,
    relation: whole?.relation,
  };
  return whole || !list ? [entry] : [entry, { ...list, selectable: false }];
};

const facetFields = (scope: ViewAt, facet: Facet, opts: SurfaceOptions): BuilderField[] => {
  if (isPreset(facet)) return [seedField(facet, presetSeed(facet), 'preset')];
  const resolved = resolvePath(scope, facet.path);
  if (!resolved) return [];
  if (resolved.kind === 'branch') {
    const { prefix } = resolved;
    const relation = describeFieldPath(scope, prefix, opts.labels)?.hops.at(-1);
    const whole = facetId(facet) === prefix ? relation : undefined;
    return [seedField(facet, branchSeed(facet, resolved, opts), prefix, whole)];
  }
  if (resolved.kind === 'collection') return collectionFields(scope, facet, resolved, opts);
  const column = builderFieldAt(scope, resolved.path, opts);
  if (!column) return [];
  return [{ ...column, label: facet.label ?? column.label, icon: facet.icon ?? column.icon }];
};

/** A decoration's facets as builder fields, to offer beside the anchor's own. A field no picker offers
 *  gives way to a facet of its name, which is the one a pick means. */
export const describeFacets = (
  scope: ViewAt,
  decoration: Decoration,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const surfaceOpts = surfaceOptionsWithLabels(decoration.labels, opts);
  const fields = decoration.facets.flatMap((facet) => facetFields(scope, facet, surfaceOpts));
  const [offered, unoffered] = partition(fields, ({ selectable }) => selectable !== false);
  const nameOf = ({ name }: BuilderField) => name;
  return [...offered, ...differenceBy(uniqBy(unoffered, nameOf), offered, nameOf)];
};
