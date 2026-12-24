import type { Condition } from '@inixiative/json-rules';
import type { Scope } from './scope';

/** The array rules around a scope, outermost first. */
const enclosingOf = (scope: Scope) =>
  [...scope.ancestors, scope].flatMap(({ enclosing }) => enclosing ?? []);

/** A rule as the engine meets it: inside the array rules around its scope. */
export const encloseInArrayRules = (scope: Scope, rule: Condition): Condition =>
  enclosingOf(scope).reduceRight(
    (inner, outer) => ({ ...outer.rule, [outer.key]: inner }) as Condition,
    rule,
  );

/** Where {@link encloseInArrayRules} puts the rule. */
export const enclosedPath = (scope: Scope): string =>
  ['$', ...enclosingOf(scope).map(({ key }) => key)].join('.');

/** A rule inside the lists around its scope and nothing else of their rules: the lens says which
 *  field it refuses, not where, so only this rule may give it one to refuse. */
export const encloseInLists = (scope: Scope, rule: Condition): Condition =>
  enclosingOf(scope).reduceRight(
    (condition, { rule: { field } }) => ({ field, arrayOperator: 'any', condition }) as Condition,
    rule,
  );
