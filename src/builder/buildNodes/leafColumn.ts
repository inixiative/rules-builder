import type { BuilderField, SurfaceOptions } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { conjoinedClauses, pinField } from './pinField';
import { fieldNamed, locateField, type Scope } from './scope';

/** The column a leaf names, and the path below it where the column is Json. */
export type LeafColumn = {
  /** The name as authored, without the sub-path. */
  name?: string;
  subPath?: string;
  /** Absent where the lens shows no such column there. */
  field?: BuilderField;
  /** What the field says of the value compared: its kind, options and operators. A sub-path lands
   *  on a value the Json column does not declare, so nothing is said of it: the generic operators
   *  stand, and the column's allowed values do not gate it. The lens checker reads it the same. */
  declaredField?: BuilderField;
  /** The scope the name resolves in. */
  namedScope?: Scope;
};

/** The Json column a name goes below (`meta.color`, `account.meta["a.b"]`). */
const jsonColumnAbove = (scope: Scope, name: string, opts: SurfaceOptions) =>
  [...name.matchAll(/[.[]/g)]
    .map(({ index }) => fieldNamed(scope, name.slice(0, index), opts))
    .find((field) => field?.acceptsSubPath);

export const leafColumnOf = ({ node, path, ctx, scope }: NodeSite): LeafColumn => {
  const name = (node as Rec).field as string | undefined;
  const located = locateField(name, scope);
  if (name === undefined || !located) return { name };
  const { namedScope } = located;
  const named = fieldNamed(namedScope, located.name, ctx.surfaceOpts);
  if (named) {
    const field = pinField(named, name, conjoinedClauses(ctx.root, path));
    return { name, field, declaredField: field, namedScope };
  }
  const json = jsonColumnAbove(namedScope, located.name, ctx.surfaceOpts);
  if (!json) return { name, namedScope };
  const below = located.name.slice(json.name.length);
  const subPath = below.startsWith('.') ? below.slice(1) : below;
  return { name: name.slice(0, -below.length), subPath, field: json, namedScope };
};
