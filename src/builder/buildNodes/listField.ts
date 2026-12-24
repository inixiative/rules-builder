import { listAt } from '../../schema/decoration';
import { type BuilderField, type ViewAt, viewAt } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { locateField } from './scope';

/** The list an array rule reads. */
export type ListField = {
  name?: string;
  /** Absent where the scope offers no such field. */
  field?: BuilderField;
  /** The model its elements belong to, and the visit the lens shows them on. Absent for a list of
   *  plain values. */
  relation?: { mapName: string; modelName: string };
  elementsAt?: ViewAt;
};

export const listFieldOf = ({ node, scope }: NodeSite): ListField => {
  const name = (node as Rec).field as string | undefined;
  const located = locateField(name, scope);
  if (!located) return { name };
  const { field } = located;
  if (field?.relation) {
    const elementsAt = viewAt(located.namedScope.at, located.name);
    return { name, field, relation: field.relation, elementsAt };
  }
  // A dotted list no picker offers (`account.contracts`, authored outside a branch) still has its
  // elements, so its subtree is built, not hidden.
  const dotted = listAt(located.namedScope.at, located.name);
  return { name, field, relation: dotted?.target, elementsAt: dotted?.targetAt };
};
