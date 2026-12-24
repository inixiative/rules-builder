import {
  type BuilderField,
  describeScopeFields,
  operatorsForKind,
  type SurfaceOptions,
  type ViewAt,
} from '../surface';
import { resolvePath } from './facetPath';
import type { Facet } from './types';

/** The element leaf's descriptor with any `kind` override applied — used to seed
 *  the value rule and (on rehydration) to retype the element surface. */
export const facetElementLeaf = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): BuilderField | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'collection' || !resolved.elementLeaf) return undefined;
  const leaf = describeScopeFields(resolved.targetAt, opts).find(
    (f) => f.name === resolved.elementLeaf,
  );
  if (!leaf) return undefined;
  return facet.kind
    ? {
        ...leaf,
        kind: facet.kind,
        operators: operatorsForKind(facet.kind, opts.targets, opts.positive && 'strict'),
      }
    : leaf;
};
