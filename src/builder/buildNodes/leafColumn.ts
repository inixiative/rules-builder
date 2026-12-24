import type { BuilderField } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { conjoinedClauses, pinField } from './pinField';
import { locateField, type Scope } from './scope';

/** The column a leaf names, and the path below it where the column is Json. */
export type LeafColumn = {
  /** The name as authored, without the sub-path. */
  name?: string;
  subPath?: string;
  /** Absent where the scope offers no such field. */
  field?: BuilderField;
  /** What the field says of the value compared: its kind, options and operators. A sub-path lands
   *  on a value the Json column does not declare, so nothing is said of it: the generic operators
   *  stand, and the column's allowed values do not gate it. The lens checker reads it the same. */
  declaredField?: BuilderField;
  /** The scope the name resolves in. */
  namedScope?: Scope;
};

export const leafColumnOf = ({ node, path, ctx, scope }: NodeSite): LeafColumn => {
  const name = (node as Rec).field as string | undefined;
  const located = locateField(name, scope);
  if (name === undefined || !located) return { name };
  const { namedScope } = located;
  if (located.field) {
    const field = pinField(located.field, name, conjoinedClauses(ctx.root, path));
    return { name, field, declaredField: field, namedScope };
  }
  const json = namedScope.fields.find(
    (f) => f.acceptsSubPath && located.name.startsWith(`${f.name}.`),
  );
  if (!json) return { name, namedScope };
  const subPath = located.name.slice(json.name.length + 1);
  return { name: name.slice(0, -subPath.length - 1), subPath, field: json, namedScope };
};
