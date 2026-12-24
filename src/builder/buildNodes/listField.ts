import { type BuilderField, type ListElements, listElementsAt } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { fieldNamed, locateField } from './scope';

/** The list an array rule reads, and its elements where they are rows of a model. */
export type ListField = Partial<ListElements> & {
  name?: string;
  /** Absent where the lens shows no such field there. */
  field?: BuilderField;
};

export const listFieldOf = ({ node, scope, ctx }: NodeSite): ListField => {
  const name = (node as Rec).field as string | undefined;
  const located = locateField(name, scope);
  if (!located) return { name };
  const { namedScope } = located;
  return {
    name,
    field: fieldNamed(namedScope, located.name, ctx.surfaceOpts),
    ...listElementsAt(namedScope.at, located.name),
  };
};
