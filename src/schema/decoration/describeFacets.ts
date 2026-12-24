import { uniqBy } from 'es-toolkit';
import type { DecorationLabels } from '../decor';
import { type BuilderField, describeFieldPath, type SurfaceOptions, type ViewAt } from '../surface';
import { columnAt } from './columnAt';
import { facetId } from './facetId';
import { type BranchResolved, type CollectionResolved, resolvePath } from './facetPath';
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
  entry: Pick<BuilderField, 'label' | 'seed'> & Partial<BuilderField>,
): BuilderField => ({
  name: facetId(facet),
  icon: facet.icon,
  kind: 'String',
  isList: false,
  isBridge: false,
  operators: { field: [], date: [], array: [] },
  ...entry,
});

/** What the labels say of the relation at `path`, for a facet that is the whole of it. */
const relationDecor = (scope: ViewAt, facet: Facet, path: string, { labels }: SurfaceOptions) =>
  facetId(facet) === path ? describeFieldPath(scope, path, labels)?.hops.at(-1) : undefined;

const branchField = (
  scope: ViewAt,
  facet: Facet,
  resolved: BranchResolved,
  opts: SurfaceOptions,
): BuilderField => {
  const { prefix } = resolved;
  const decor = relationDecor(scope, facet, prefix, opts);
  return seedField(facet, {
    label: facet.label ?? decor?.label ?? prefix,
    icon: facet.icon ?? decor?.icon,
    seed: branchSeed(facet, resolved, opts),
  });
};

/** The entry of a collection facet, and a field no picker offers for the list its rule is over,
 *  which that rule's `field` resolves by. A facet that is the whole list is that field itself. */
const collectionFields = (
  scope: ViewAt,
  facet: Facet,
  resolved: CollectionResolved,
  opts: SurfaceOptions,
): BuilderField[] => {
  const { listField, listPath, target, elementLeaf } = resolved;
  const isWhole = facetId(facet) === listPath;
  const decor = relationDecor(scope, facet, listPath, opts);
  const list = isWhole ? undefined : columnAt(scope, listPath, opts);
  const entry = seedField(facet, {
    label: facet.label ?? decor?.label ?? elementLeaf ?? listField,
    icon: facet.icon ?? decor?.icon,
    kind: facet.kind ?? 'String',
    isList: true,
    relation: isWhole ? target : undefined,
    seed: collectionSeed(facet, resolved, opts),
  });
  return list ? [entry, { ...list, selectable: false }] : [entry];
};

const facetFields = (scope: ViewAt, facet: Facet, opts: SurfaceOptions): BuilderField[] => {
  if (isPreset(facet))
    return [seedField(facet, { label: facet.label ?? 'preset', seed: presetSeed(facet) })];
  const resolved = resolvePath(scope, facet.path);
  if (!resolved) return [];
  if (resolved.kind === 'branch') return [branchField(scope, facet, resolved, opts)];
  if (resolved.kind === 'collection') return collectionFields(scope, facet, resolved, opts);
  const column = columnAt(scope, resolved.path, opts);
  if (!column) return [];
  return [{ ...column, label: facet.label ?? column.label, icon: facet.icon ?? column.icon }];
};

/** A decoration's facets as builder fields, to offer beside the anchor's own. */
export const describeFacets = (
  scope: ViewAt,
  decoration: Decoration,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const surfaceOpts = surfaceOptionsWithLabels(decoration.labels, opts);
  const fields = decoration.facets.flatMap((facet) => facetFields(scope, facet, surfaceOpts));
  return uniqBy(fields, (field) => (field.selectable === false ? field.name : field));
};
