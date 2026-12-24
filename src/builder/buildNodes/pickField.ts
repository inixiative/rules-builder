import { ruleForField } from '../nodes';
import type { Rec } from './context';
import { type NodeSite, replaceNode } from './nodeSite';
import { locate } from './scope';

/** Starts the rule over on another field, spelled as it was picked (`$$.tier`). A name the scope
 *  does not have picks nothing. */
export const pickField = (site: NodeSite, name: string): void => {
  const field = locate(name, site.scope)?.field;
  if (!field) return;
  const id = (site.node as Rec).__id as string | undefined;
  replaceNode(site, ruleForField({ ...field, name }, id));
};
