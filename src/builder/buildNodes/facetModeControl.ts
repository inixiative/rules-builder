import type { Condition } from '@inixiative/json-rules';
import type { Facet } from '../../schema/decoration';
import type { Rec } from './context';
import type { FacetModeControl } from './controls';
import { commitNode, type NodeSite } from './nodeSite';
import { stampAt } from './stampAt';
import { withKey } from './withKey';

/**
 * The faceted ⇄ raw toggle — the session escape hatch from facet capture. `raw`
 * writes `__facetId: null`: recognition suspends, the hoist drops, and the
 * identity rows render as plain editable children. `faceted` searches again, as
 * a load does — recognition resumes iff the rows still form a facet. Offered
 * whenever a facet governs the node or a detach is active.
 */
export const facetModeControl = (
  site: NodeSite,
  facet: Facet | undefined,
): FacetModeControl | undefined => {
  const rec = site.node as Rec;
  const value = rec.__facetId === null ? 'raw' : 'faceted';
  if (!facet && value === 'faceted') return undefined;
  return {
    value,
    set: (mode) => {
      if (mode === value) return;
      if (mode === 'raw') return commitNode(site, withKey(rec, '__facetId', null));
      commitNode(site, stampAt(site, withKey(rec, '__facetId', undefined) as Condition));
    },
  };
};
