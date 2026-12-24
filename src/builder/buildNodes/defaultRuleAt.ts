import type { Condition } from '@inixiative/json-rules';
import { defaultField } from '../../schema/surface';
import { isRuleable } from './fieldOptions';
import { newRuleAt } from './newRuleAt';
import type { NodeSite } from './nodeSite';

/** The rule a site starts with before the user picks a field. */
export const defaultRuleAt = (site: NodeSite): Condition => {
  const field = defaultField(site.scope.fields.filter((f) => isRuleable(f, site.ctx)));
  return field ? newRuleAt(site, field) : { field: '', operator: 'equals', value: '' };
};
