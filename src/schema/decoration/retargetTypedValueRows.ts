import { type Condition, mapCondition } from '@inixiative/json-rules';
import { compact } from 'es-toolkit';
import { ruleForField } from '../../builder/nodes';
import { groupOperator } from '../../core/tree';
import type { BuilderField, ViewAt } from '../surface';
import { conjoinedClauses, leadingIdentityCount } from './identity';
import { activeTypedValueField, matchesValueField, resolveTypedValue } from './typedValue';
import type { Facet } from './types';

/** `condition` with each row on another of the facet's `typedValue` columns made a blank one on the
 *  active column. The clauses that make the rule the facet, and rows on other fields, stay. */
export const retargetTypedValueRows = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition,
  fields: BuilderField[],
): Condition => {
  const typedValue = resolveTypedValue(scope, facet);
  if (!typedValue) return condition;
  const activeName = activeTypedValueField(typedValue, facet, condition);
  const active = fields.find(({ name }) => name === activeName);
  if (!active) return condition;

  const columns = compact([typedValue.elementLeaf, ...Object.values(typedValue.types)]);
  const isOnAnother = (field: string): boolean =>
    !matchesValueField(field, active.name) &&
    columns.some((column) => matchesValueField(field, column));
  const retarget = (row: Condition): Condition =>
    mapCondition(row, {
      below: () => false,
      after: (rule) =>
        typeof rule.field === 'string' && isOnAnother(rule.field)
          ? ruleForField(active, typeof rule.__id === 'string' ? rule.__id : undefined)
          : (rule as Condition),
    });
  if (groupOperator(condition) !== 'all') return retarget(condition);
  const identityCount = leadingIdentityCount(scope, facet, condition);
  return {
    ...(condition as object),
    all: conjoinedClauses(condition).map((clause, i) =>
      i < identityCount ? clause : retarget(clause),
    ),
  };
};
