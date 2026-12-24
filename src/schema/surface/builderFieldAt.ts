import type { BuilderField } from './builderField';
import { describeFieldPath } from './describeFieldPath';
import { makeFieldDescriber } from './makeFieldDescriber';
import type { SurfaceOptions } from './surfaceOptions';
import type { ViewAt } from './view';

/** The field a path ends on (`account.age`, `account["age"]`), named by the whole path. */
export const builderFieldAt = (
  scope: ViewAt,
  path: string,
  opts: SurfaceOptions = {},
): BuilderField | undefined => {
  const described = describeFieldPath(scope, path);
  const hop = described?.hops.at(-1);
  if (!hop || described?.jsonSubPath.length) return undefined;
  const field = makeFieldDescriber(hop.scope, hop, opts)(hop.field, hop.entry);
  return { ...field, name: path };
};
