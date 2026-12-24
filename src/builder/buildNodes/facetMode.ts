import { omit } from 'es-toolkit';
import type { Facet } from '../../schema/decoration';
import type { Rec } from './context';
import type { FacetModeControl } from './controls';
import { type NodeSite, replaceNode } from './nodeSite';

/**
 * The faceted ⇄ raw toggle — the session escape hatch from facet capture. `raw`
 * writes `__facetId: null`: recognition suspends, hoist/lock drop, and the
 * identity rows render as plain editable children. `faceted` deletes the key,
 * reopening the node to search — recognition resumes iff the rows still form
 * the facet. Offered whenever a facet governs the node or a detach is active.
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
      replaceNode(site, mode === 'raw' ? { ...rec, __facetId: null } : omit(rec, ['__facetId']));
    },
  };
};
