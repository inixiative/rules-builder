import {
  type BuilderField,
  describeScopeFields,
  type SurfaceOptions,
  type ViewAt,
  viewAt,
} from '../surface';
import { resolvePath } from './facetPath';
import type { Facet } from './types';

/** Every field a branch's rules may read, named by its path from the branch's own scope: the
 *  model's, and those of each to-one relation the lens turns on below it. A list stays one field,
 *  since only an array rule reads its elements. */
export const branchFields = (
  target: ViewAt,
  prefix: string,
  opts: SurfaceOptions = {},
): BuilderField[] =>
  describeScopeFields(target, opts).flatMap((field) => {
    const name = `${prefix}.${field.name}`;
    return field.relation && !field.isList
      ? branchFields(viewAt(target, field.name), name, opts)
      : [{ ...field, name }];
  });

/** A branch facet's prefix and fields. `undefined` for any other facet. */
export const facetBranchScope = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): { prefix: string; fields: BuilderField[] } | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'branch') return undefined;
  const { prefix, targetAt } = resolved;
  return { prefix, fields: branchFields(targetAt, prefix, opts) };
};
