import { type Condition, mapCondition } from '@inixiative/json-rules';
import { compact } from 'es-toolkit';
import { ruleForField } from '../../builder/nodes';
import { groupChildren, groupOperator } from '../../core/tree';
import type { BuilderField, ViewAt } from '../surface';
import { leadingIdentityCount } from './identity';
import { activeTypedValueField, matchesValueField, resolveTypedValue } from './typedValue';
import type { Facet } from './types';

/** `condition` with every user row on another value field of the facet's
 *  `typedValue` family replaced by a fresh rule on the active value field.
 *  Leading identity clauses (`where` and hoisted selector clauses) and rows on
 *  unrelated fields pass through untouched. */
export const retargetTypedValueRows = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition,
  fields: BuilderField[],
): Condition => {
  const tv = resolveTypedValue(scope, facet);
  if (!tv) return condition;
  const targetName = activeTypedValueField(tv, facet, condition);
  const target = targetName ? fields.find((f) => f.name === targetName) : undefined;
  if (!target) return condition;
  const family = compact([tv.elementLeaf, ...Object.values(tv.types)]);
  const isReplaced = (name: string): boolean =>
    !matchesValueField(name, target.name) &&
    family.some((sibling) => matchesValueField(name, sibling));
  const walk = (cond: Condition): Condition =>
    mapCondition(cond, {
      below: () => false,
      after: (rule) =>
        typeof rule.field === 'string' && isReplaced(rule.field)
          ? ruleForField(target, typeof rule.__id === 'string' ? rule.__id : undefined)
          : (rule as Condition),
    });
  // Preserve leading identity clauses (`where` + hoisted selectors) untouched.
  const lead = leadingIdentityCount(scope, facet, condition);
  if (lead > 0 && groupOperator(condition) === 'all') {
    const kids = groupChildren(condition) ?? [];
    return {
      ...(condition as Record<string, unknown>),
      all: [...kids.slice(0, lead), ...kids.slice(lead).map(walk)],
    } as Condition;
  }
  return walk(condition);
};
