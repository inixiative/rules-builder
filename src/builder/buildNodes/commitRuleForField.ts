import { facetId, scopedFacetId } from '../../schema/decoration';
import { ruleForField } from '../nodes';
import type { Rec } from './context';
import { commitNode, type NodeSite } from './nodeSite';
import { locateField } from './scope';

/** Starts the rule over on another field, spelled as it was picked (`$$.tier`). One picked by a facet's
 *  name is stamped as that facet, as a load would. A name the scope does not have picks nothing. */
export const commitRuleForField = (site: NodeSite, name: string): void => {
  const { at, decoration } = site.scope;
  const field = locateField(name, site.scope)?.field;
  if (!field) return;
  const id = (site.node as Rec).__id as string | undefined;
  const rule = ruleForField({ ...field, name }, id);
  const facet = decoration?.facets.find((offered) => facetId(offered) === name);
  commitNode(site, facet ? { ...(rule as Rec), __facetId: scopedFacetId(at, facet) } : rule);
};
