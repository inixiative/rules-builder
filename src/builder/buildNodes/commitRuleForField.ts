import type { Rec } from './context';
import { newRuleAt } from './newRuleAt';
import { commitNode, type NodeSite } from './nodeSite';
import { locateField } from './scope';

/** Starts the rule over on another field, spelled as it was picked (`$$.tier`). A name the scope
 *  does not have picks nothing. */
export const commitRuleForField = (site: NodeSite, name: string): void => {
  const field = locateField(name, site.scope)?.field;
  if (!field) return;
  const id = (site.node as Rec).__id as string | undefined;
  commitNode(site, newRuleAt(site, { ...field, name }, id));
};
