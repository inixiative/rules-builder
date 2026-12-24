import type { BuilderField } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { axisSiblings, pinField } from './pinField';
import { locate, type Scope } from './scope';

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
  declared?: BuilderField;
  /** The scope the name resolves in. */
  frame?: Scope;
};

export const leafColumnOf = ({ node, path, ctx, scope }: NodeSite): LeafColumn => {
  const name = (node as Rec).field as string | undefined;
  const located = name === undefined ? undefined : locate(name, scope);
  if (name === undefined || !located) return { name };
  const { frame, prefix } = located;
  const named = frame.fields.find((f) => f.name === located.name);
  if (named) {
    const field = pinField(named, name, axisSiblings(ctx.root, path));
    return { name, field, declared: field, frame };
  }
  const json = frame.fields.find((f) => f.acceptsSubPath && located.name.startsWith(`${f.name}.`));
  if (!json) return { name, frame };
  const subPath = located.name.slice(json.name.length + 1);
  return { name: `${prefix}${json.name}`, subPath, field: json, frame };
};
