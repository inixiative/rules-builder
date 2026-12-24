import { type Condition, validateRule, validateRuleInLens } from '@inixiative/json-rules';
import { anchorPathOf, ruleContextOf, type ViewAt, viewRoot } from '../surface';
import { collectionsOf, resolvePath } from './facetPath';

/** Whether `rule` is a valid one, which the lens admits where it is written for `scope`, as the engine
 *  meets it: inside one array rule per list on the way there. */
export const isAdmittedAt = (scope: ViewAt, rule: Condition): boolean => {
  const { lens } = scope.view;
  const lists = collectionsOf(resolvePath(viewRoot(scope.view), anchorPathOf(scope)));
  const enclosed = lists.reduceRight<Condition>(
    (condition, { listPath }) => ({ field: listPath, arrayOperator: 'any', condition }),
    rule,
  );
  return (
    validateRuleInLens(enclosed, lens).ok &&
    validateRule(enclosed, { target: 'check', ...ruleContextOf(lens, {}) }).ok
  );
};
