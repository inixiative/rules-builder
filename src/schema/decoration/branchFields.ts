import { type BuilderField, describeRowFields, type SurfaceOptions, type ViewAt } from '../surface';
import { resolveFacet } from './facetPath';
import type { Facet } from './types';

/** Every field a branch's rules may read, named by its path from the scope the branch is offered at:
 *  the model's, and those of each to-one relation the lens turns on below it. A list stays one
 *  field, since only an array rule reads its elements. */
export const branchFields = (
  targetAt: ViewAt,
  prefix: string,
  opts: SurfaceOptions = {},
): BuilderField[] =>
  describeRowFields(targetAt, opts).map(({ path, field }) => ({
    ...field,
    name: `${prefix}.${path}`,
  }));

/** A branch facet's prefix and fields. `undefined` for any other facet. */
export const facetBranchScope = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): { prefix: string; fields: BuilderField[] } | undefined => {
  const resolved = resolveFacet(scope, facet);
  if (resolved?.kind !== 'branch') return undefined;
  const { prefix, targetAt } = resolved;
  return { prefix, fields: branchFields(targetAt, prefix, opts) };
};
