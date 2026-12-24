import type { BuilderField } from './builderField';
import { lastHopAt } from './lastHopAt';
import { makeFieldDescriber } from './makeFieldDescriber';
import type { SurfaceOptions } from './surfaceOptions';
import type { ViewAt } from './view';

/** The field a path ends on (`account.age`, `account["age"]`), named by the whole path. None past a
 *  list. */
export const builderFieldAt = (
  scope: ViewAt,
  path: string,
  opts: SurfaceOptions = {},
): BuilderField | undefined => {
  const hop = lastHopAt(scope, path);
  if (!hop) return undefined;
  const field = makeFieldDescriber(hop.scope, hop, opts)(hop.field, hop.entry);
  return { ...field, name: path };
};
