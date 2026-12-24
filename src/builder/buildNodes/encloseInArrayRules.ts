import type { Condition } from '@inixiative/json-rules';
import type { EnclosingArrayRule, Scope } from './scope';

/** The array rules around a scope, outermost first. */
const enclosingArrayRulesOf = (scope: Scope): EnclosingArrayRule[] =>
  [...scope.ancestors, scope].flatMap(({ enclosingArrayRule }) => enclosingArrayRule ?? []);

/** A rule as the engine meets it, inside the array rules around its scope. Whatever else those ask
 *  of their elements is judged where it stands, so it is left blank here. */
export const encloseInArrayRules = (scope: Scope, rule: Condition): Condition =>
  enclosingArrayRulesOf(scope).reduceRight((inner, { rule: arrayRule, key }) => {
    const other = key === 'condition' ? 'filter' : 'condition';
    const blank = arrayRule[other] === undefined ? {} : { [other]: { all: [] } };
    return { ...arrayRule, ...blank, [key]: { all: [inner] } } as Condition;
  }, rule);

/** Where {@link encloseInArrayRules} puts the rule. */
export const enclosedPath = (scope: Scope): string =>
  ['$', ...enclosingArrayRulesOf(scope).map(({ key }) => `${key}.all[0]`)].join('.');

/** A rule inside the lists around its scope and nothing else of their rules: the lens says which
 *  field it refuses, not where, so only this rule may give it one to refuse. */
export const encloseInLists = (scope: Scope, rule: Condition): Condition =>
  enclosingArrayRulesOf(scope).reduceRight(
    (condition, { rule: { field } }) => ({ field, arrayOperator: 'any', condition }) as Condition,
    rule,
  );
