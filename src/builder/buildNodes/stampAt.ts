import type { Condition } from '@inixiative/json-rules';
import { normalizeGroups } from '../../core/tree';
import { stampNode } from '../../schema/decoration';
import type { NodeSite } from './nodeSite';

/** A rule about to be written at a site, with the facets it holds stamped as a load would there: of
 *  those offered, or of `facets` alone. */
export const stampAt = (
  { path, scope }: NodeSite,
  rule: Condition,
  facets = scope.decoration?.facets,
): Condition => {
  const { at, ancestors, decoration } = scope;
  if (!decoration || !facets) return rule;
  const place = {
    scope: at,
    ancestors: ancestors.map((around) => around.at),
    decoration: { ...decoration, facets },
  };
  return stampNode(normalizeGroups(rule), place, path.length === 0);
};
