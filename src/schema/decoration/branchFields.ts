import {
  type BuilderField,
  describeScopeFields,
  type SurfaceOptions,
  type ViewAt,
  viewAt,
} from '../surface';
import { resolvePath } from './facetPath';
import type { Facet } from './types';

/**
 * The field surface a branch facet's group is authored against, each re-`name`d to
 * its `prefix.…` dotted path so a leaf emits the real path. It walks the visits the
 * lens shows below the branch — the lens fixes the depth (only relations turned on
 * are followed, and model defaults grow a tree), so there is no cap here. It
 * reaches:
 *  - scalar/enum values of the branch model and its nested to-one relations
 *    (`account.owner.email`) — the nested-branch case as flattened deep paths;
 *  - **list relations** at each level, kept selectable so they build a nested array
 *    node (`account.contracts …`) rather than a broken flat leaf.
 */
export const branchFields = (
  target: ViewAt,
  prefix: string,
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const out: BuilderField[] = [];
  const walk = (at: ViewAt, path: string) => {
    for (const f of describeScopeFields(at, opts)) {
      const name = `${path}.${f.name}`;
      if (f.isList) {
        out.push({ ...f, name }); // a list → an array node, never descended flat
      } else if (f.relation) {
        walk(viewAt(at, f.name), name);
      } else {
        out.push({ ...f, name });
      }
    }
  };
  walk(target, prefix);
  return out;
};

/** The scope a branch facet's group is authored against — its `prefix` and the
 *  prefixed field surface. `undefined` when the facet isn't a branch. */
export const facetBranchScope = (
  scope: ViewAt,
  facet: Facet,
  opts: SurfaceOptions = {},
): { prefix: string; fields: BuilderField[] } | undefined => {
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'branch') return undefined;
  return {
    prefix: resolved.prefix,
    fields: branchFields(resolved.targetAt, resolved.prefix, opts),
  };
};
