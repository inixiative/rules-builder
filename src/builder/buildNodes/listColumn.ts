import { type BuilderField, listRelationScopeAt, type ViewAt, viewAt } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { locate } from './scope';

/** The list an array rule reads. */
export type ListColumn = {
  name?: string;
  /** Absent where the scope offers no such field. */
  field?: BuilderField;
  /** The model its elements belong to, and the visit the lens shows them on. Absent for a list of
   *  plain values. */
  relation?: { mapName: string; modelName: string };
  elementsAt?: ViewAt;
};

export const listColumnOf = ({ node, scope }: NodeSite): ListColumn => {
  const name = (node as Rec).field as string | undefined;
  const located = name === undefined ? undefined : locate(name, scope);
  if (!located) return { name };
  const field = located.frame.fields.find((f) => f.name === located.name);
  if (field?.relation) {
    const elementsAt = viewAt(located.frame.at, located.name);
    return { name, field, relation: field.relation, elementsAt };
  }
  // A dotted list no picker offers (`account.contracts`, authored outside a branch) still has its
  // elements, so its subtree is built, not hidden.
  const dotted = listRelationScopeAt(located.frame.at, located.name);
  return { name, field, relation: dotted?.target, elementsAt: dotted?.at };
};
