import { type Facet, isPreset } from '../../schema/decoration';
import type { NodeSite } from './nodeSite';

/** The site to build what a node holds from. Nothing in a preset is another facet: its variables are
 *  found by their place in its rule, which a facet's lifted clauses would shift. */
export const siteWithin = (site: NodeSite, facet: Facet | undefined): NodeSite =>
  facet && isPreset(facet) ? { ...site, scope: { ...site.scope, decoration: undefined } } : site;
