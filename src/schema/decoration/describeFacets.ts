import type { DecorationLabels } from '../decor';
import {
  type BuilderField,
  describeFieldPath,
  describeScopeFields,
  type SurfaceOptions,
  type ViewAt,
} from '../surface';
import { facetId } from './facetId';
import { type LeafResolved, resolvePath } from './facetPath';
import { branchSeed, collectionSeed } from './facetSeed';
import { presetSeed } from './preset';
import type { Decoration, Facet } from './types';

const buildLeafField = (
  facet: Facet,
  resolved: LeafResolved,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  if (facet.path === undefined) return undefined;
  const base = describeScopeFields(resolved.owner, opts).find((f) => f.name === resolved.field);
  if (!base) return undefined;
  return {
    ...base,
    name: facet.path,
    label: facet.label ?? base.label,
    icon: facet.icon ?? base.icon,
  };
};

/** Attach `labels` onto `opts` when `opts.labels` is unset. */
export const surfaceOptionsWithLabels = (
  labels: DecorationLabels | undefined,
  opts: SurfaceOptions = {},
): SurfaceOptions => (opts.labels || !labels ? opts : { ...opts, labels });

/**
 * Resolve a decoration's `facets` into `BuilderField`s to concat onto the anchor
 * surface. A leaf facet emits its real path as the rule `field`. A collection
 * facet contributes a **selector** field (carrying the `seed` array node the
 * picker inserts) and, when the array field isn't itself pickable, a non-pickable
 * **resolver** field so the seeded node's dotted `field` resolves its relation.
 */
export const describeFacets = (
  scope: ViewAt,
  decoration: Decoration,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const out: BuilderField[] = [];
  const surfaceOpts = surfaceOptionsWithLabels(decoration.labels, opts);
  const resolverFor = new Set<string>();
  for (const facet of decoration.facets) {
    if (facet.condition !== undefined) {
      // A preset: select it and its whole condition drops in as one atomic node.
      out.push({
        name: facetId(facet),
        label: facet.label ?? 'preset',
        icon: facet.icon,
        kind: 'String',
        isList: false,
        isBridge: false,
        operators: { field: [], date: [], array: [] },
        seed: presetSeed(facet),
      });
      continue;
    }
    const resolved = resolvePath(scope, facet.path);
    if (!resolved) continue;
    if (resolved.kind === 'leaf') {
      const field = buildLeafField(facet, resolved, surfaceOpts);
      if (field) out.push(field);
      continue;
    }
    if (resolved.kind === 'branch') {
      const id = facetId(facet);
      const isWhole = id === resolved.prefix;
      const needsDecor =
        isWhole &&
        surfaceOpts.labels !== undefined &&
        (facet.label === undefined || facet.icon === undefined);
      const branchHop = needsDecor
        ? describeFieldPath(scope, resolved.prefix, surfaceOpts.labels)?.hops.at(-1)
        : undefined;
      out.push({
        name: id,
        label: facet.label ?? branchHop?.label ?? resolved.prefix,
        icon: facet.icon ?? branchHop?.icon,
        kind: 'String',
        isList: false,
        isBridge: false,
        operators: { field: [], date: [], array: [] },
        seed: branchSeed(facet, resolved, surfaceOpts),
      });
      continue;
    }
    const id = facetId(facet);
    const isWhole = id === resolved.listPath;
    const needsDecor =
      isWhole &&
      surfaceOpts.labels !== undefined &&
      (facet.label === undefined || facet.icon === undefined);
    const wholeHop = needsDecor
      ? describeFieldPath(scope, resolved.listPath, surfaceOpts.labels)?.hops.at(-1)
      : undefined;
    out.push({
      name: id,
      label: facet.label ?? wholeHop?.label ?? resolved.elementLeaf ?? resolved.listField,
      icon: facet.icon ?? wholeHop?.icon,
      kind: facet.kind ?? 'String',
      isList: true,
      isBridge: false,
      relation: isWhole ? resolved.target : undefined,
      operators: { field: [], date: [], array: [] },
      seed: collectionSeed(scope, facet, surfaceOpts),
    });
    if (!isWhole && !resolverFor.has(resolved.listPath)) {
      resolverFor.add(resolved.listPath);
      const list = describeScopeFields(resolved.listOwner, surfaceOpts).find(
        (f) => f.name === resolved.listField,
      );
      if (list) out.push({ ...list, name: resolved.listPath, selectable: false, seed: undefined });
    }
  }
  return out;
};
