import { type Condition, validateRuleInLens } from '@inixiative/json-rules';
import { anchorPathOf, type ViewAt, viewRoot } from '../surface';
import { resolvePath } from './facetPath';

/** `rule` as the engine meets it at `path`: inside one array rule per list on the way there. */
const encloseAt = (from: ViewAt, path: string | undefined, rule: Condition): Condition => {
  const list = resolvePath(from, path);
  if (list?.kind !== 'collection') return rule;
  const condition = encloseAt(list.targetAt, list.elementLeaf, rule);
  return { field: list.listPath, arrayOperator: 'any', condition };
};

/** Whether the lens admits `rule` where it is written for `scope`. */
export const isAdmittedAt = (scope: ViewAt, rule: Condition): boolean =>
  validateRuleInLens(encloseAt(viewRoot(scope.view), anchorPathOf(scope), rule), scope.view.lens)
    .ok;
