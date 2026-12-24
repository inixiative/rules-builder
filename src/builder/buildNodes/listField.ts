import { pathSegments } from '@inixiative/json-rules';
import { type BuilderField, type ViewAt, viewAt } from '../../schema/surface';
import type { Rec } from './context';
import type { NodeSite } from './nodeSite';
import { fieldNamed, locateField } from './scope';

/** The list an array rule reads. */
export type ListField = {
  name?: string;
  /** Absent where the lens shows no such field there. */
  field?: BuilderField;
  /** The model its elements belong to, and the visit the lens shows them on. Absent for a list of
   *  plain values. */
  relation?: { mapName: string; modelName: string };
  elementsAt?: ViewAt;
};

export const listFieldOf = ({ node, scope, ctx }: NodeSite): ListField => {
  const name = (node as Rec).field as string | undefined;
  const located = locateField(name, scope);
  if (!located) return { name };
  const { namedScope } = located;
  const field = fieldNamed(namedScope, located.name, ctx.surfaceOpts);
  if (!field?.relation) return { name, field };
  const elementsAt = viewAt(namedScope.at, pathSegments(located.name).join('.'));
  return { name, field, relation: field.relation, elementsAt };
};
