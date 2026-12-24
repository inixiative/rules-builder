import { walkLensPath } from '@inixiative/json-rules';
import type { PathHop } from '../decor';
import { CANONICAL_DOTTED_PATH } from './pathSyntax';
import { anchorPathOf, type ViewAt } from './view';

/** The relation hops from the lens anchor down to `scope` (`[]` at the anchor). */
export const anchorHopsOf = (scope: ViewAt): readonly PathHop[] => {
  const scopeAnchorPath = anchorPathOf(scope);
  if (!scopeAnchorPath || !CANONICAL_DOTTED_PATH.test(scopeAnchorPath)) return [];
  const walked = walkLensPath(scope.view.lens, scopeAnchorPath);
  return walked.outcome === 'resolved' ? walked.hops : [];
};
