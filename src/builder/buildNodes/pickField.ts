import type { BuilderField } from '../../schema/surface';
import { ruleForField } from '../nodes';
import type { Rec } from './context';
import { type NodeSite, replaceNode } from './nodeSite';
import { locate, type Scope } from './scope';

/** The field a name picks, spelled as the rule will spell it (`$$.tier`). */
export const pickedField = (name: string, scope: Scope): BuilderField | undefined => {
  const located = locate(name, scope);
  const field = located?.frame.fields.find((f) => f.name === located.name);
  return field && { ...field, name };
};

/** Starts the rule over on another field. A name the scope does not offer picks nothing. */
export const pickField = (site: NodeSite, name: string): void => {
  const field = pickedField(name, site.scope);
  if (field) replaceNode(site, ruleForField(field, (site.node as Rec).__id as string | undefined));
};
