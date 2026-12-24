import { type Condition, validateRuleInLens } from '@inixiative/json-rules';
import { anchorPathOf, type ViewAt, viewRoot } from '../surface';
import { collectionsOf, resolvePath } from './facetPath';

/** Whether the lens admits `rule` where it is written for `scope`, as the engine meets it: inside
 *  one array rule per list on the way there. */
export const isAdmittedAt = (scope: ViewAt, rule: Condition): boolean => {
  const lists = collectionsOf(resolvePath(viewRoot(scope.view), anchorPathOf(scope)));
  const enclosed = lists.reduceRight<Condition>(
    (condition, { listPath }) => ({ field: listPath, arrayOperator: 'any', condition }),
    rule,
  );
  return validateRuleInLens(enclosed, scope.view.lens).ok;
};
