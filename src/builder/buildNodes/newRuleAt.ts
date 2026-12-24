import type { Condition } from '@inixiative/json-rules';
import { facetId } from '../../schema/decoration';
import type { BuilderField } from '../../schema/surface';
import { ruleForField } from '../nodes';
import type { NodeSite } from './nodeSite';
import { stampAt } from './stampAt';

/** A new rule on a field a site offers. It is stamped as the facet picked before any other, since the
 *  row it starts with could be several. */
export const newRuleAt = (site: NodeSite, field: BuilderField, keepId?: string): Condition => {
  const picked = site.scope.decoration?.facets.filter((facet) => facetId(facet) === field.name);
  return stampAt(site, stampAt(site, ruleForField(field, keepId), picked));
};
