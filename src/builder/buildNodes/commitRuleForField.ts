import { facetId } from '../../schema/decoration';
import { ruleForField } from '../nodes';
import type { Rec } from './context';
import { commitNode, type NodeSite } from './nodeSite';
import { locateField } from './scope';
import { stampAt } from './stampAt';

/** Starts the rule over on another field, spelled as it was picked (`$$.tier`). A name the scope
 *  does not have picks nothing. */
export const commitRuleForField = (site: NodeSite, name: string): void => {
  const field = locateField(name, site.scope)?.field;
  if (!field) return;
  const id = (site.node as Rec).__id as string | undefined;
  const rule = ruleForField({ ...field, name }, id);
  // Stamped as the facet picked before any other, since the row it starts with could be several.
  const picked = site.scope.decoration?.facets.filter((facet) => facetId(facet) === name);
  commitNode(site, stampAt(site, stampAt(site, rule, picked)));
};
