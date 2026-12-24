import type { BuilderField } from './builderField';
import { describeFieldPath } from './describeFieldPath';
import { describeScopeFields } from './describeScopeFields';
import type { SurfaceOptions } from './surfaceOptions';
import type { ViewAt } from './view';

/** The field a dotted path ends on, named by the whole path. */
export const builderFieldAt = (
  scope: ViewAt,
  path: string,
  opts?: SurfaceOptions,
): BuilderField | undefined => {
  const described = describeFieldPath(scope, path);
  const hop = described?.hops.at(-1);
  if (!hop || described?.jsonSubPath.length) return undefined;
  const field = describeScopeFields(hop.scope, opts).find((f) => f.name === hop.field);
  return field && { ...field, name: path };
};
