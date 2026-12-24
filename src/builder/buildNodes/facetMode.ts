import type { Condition } from '@inixiative/json-rules';
import { type RulePath, setNode } from '../../core/tree';
import type { Facet } from '../../schema/decoration';
import type { Ctx, Rec } from './context';
import type { FacetModeControl } from './controls';

/**
 * The faceted ⇄ raw toggle — the session escape hatch from facet capture. `raw`
 * writes `__facetId: null`: recognition suspends, hoist/lock drop, and the
 * identity rows render as plain editable children. `faceted` deletes the key,
 * reopening the node to search — recognition resumes iff the rows still form
 * the facet. Offered whenever a facet governs the node or a detach is active.
 */
export const facetModeControl = (
  matched: Facet | undefined,
  rec: Rec,
  path: RulePath,
  ctx: Ctx,
): FacetModeControl | undefined => {
  const detached = rec.__facetId === null;
  if (!matched && !detached) return undefined;
  return {
    value: detached ? 'raw' : 'faceted',
    set: (mode) => {
      if ((mode === 'raw') === detached) return;
      const { __facetId: _f, ...restRec } = rec;
      ctx.commit(
        setNode(
          ctx.root,
          path,
          (mode === 'raw' ? { ...rec, __facetId: null } : restRec) as Condition,
        ),
      );
    },
  };
};
