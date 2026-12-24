import type { Condition } from '@inixiative/json-rules';
import { partition } from 'es-toolkit';
import {
  describeFacets,
  type Facet,
  facetElementLeaf,
  scopedDecoration,
  typedValueFieldFor,
} from '../../schema/decoration';
import { type BuilderField, describeScopeFields } from '../../schema/surface';
import type { Rec } from './context';
import type { ListColumn } from './listColumn';
import type { NodeSite } from './nodeSite';
import type { Scope } from './scope';

/** An array rule's elements: the related model as the lens shows it at the relation's path, with
 *  only the relations turned on there. */
export type ElementScopes = {
  /** What an element rule's `condition` sees: the model's own facets are recognised in it. */
  faceted: Scope;
  /** What a filter, a sort and an aggregate see, where none is: a facet that would write a whole
   *  rule is not offered, and the column it stood for is. */
  plain: Scope;
};

/** Facets lead the picker, and a column one of them names is not offered twice. */
const ledByFacets = (facets: BuilderField[], columns: BuilderField[]): BuilderField[] => {
  const named = new Set(facets.filter((f) => f.selectable !== false).map((f) => f.name));
  return [...facets, ...columns.filter((f) => !named.has(f.name))];
};

export const elementScopesOf = (
  { node, scope, ctx }: NodeSite,
  { name, relation, elementsAt: at }: ListColumn,
  facet: Facet | undefined,
): ElementScopes | undefined => {
  if (!relation || !at) return undefined;
  const leaf = facet && facetElementLeaf(scope.at, facet, ctx.surfaceOpts);
  const columns = describeScopeFields(at, ctx.surfaceOpts).map((f) =>
    f.name === leaf?.name ? leaf : f,
  );
  const decoration = scopedDecoration(ctx.decoration, relation.mapName, relation.modelName);
  const facets = decoration ? describeFacets(at, decoration, ctx.surfaceOpts) : [];
  // A new row starts on the first field: the value column of the custom field picked.
  const valueField =
    facet && typedValueFieldFor(scope.at, facet, (node as Rec).condition as Condition | undefined);
  const scopeOf = (offered: BuilderField[], recognised?: Scope['decoration']): Scope => ({
    at,
    fields: partition(ledByFacets(offered, columns), (f) => f.name === valueField).flat(),
    decoration: recognised,
    ancestors: [...scope.ancestors, scope],
    via: name,
  });
  return {
    faceted: scopeOf(facets, decoration),
    plain: scopeOf(facets.filter((f) => !f.seed)),
  };
};
