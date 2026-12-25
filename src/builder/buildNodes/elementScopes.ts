import type { Condition } from '@inixiative/json-rules';
import { compact, keyBy, partition } from 'es-toolkit';
import {
  describeFacets,
  type Facet,
  facetElementLeaf,
  scopedDecoration,
  typedValueFieldFor,
  withFacetsFirst,
  withoutFacets,
} from '../../schema/decoration';
import { type BuilderField, describeScopeFields, withSourcedRelations } from '../../schema/surface';
import type { Rec } from './context';
import type { ListField } from './listField';
import type { NodeSite } from './nodeSite';
import type { Scope } from './scope';

/** An array rule's elements: the related model as the lens shows it at the relation's path, with
 *  only the relations turned on there. */
export type ElementScopes = {
  /** What an element rule's `condition` sees: the model's own facets are recognized in it. */
  faceted: Scope;
  /** What a filter, a sort and an aggregate see, where none is: a facet that would write a whole
   *  rule is not offered, and the column it stood for is. */
  plain: Scope;
};

export const elementScopesOf = (
  { node, scope, ctx }: NodeSite,
  { relation, elementsAt: at }: ListField,
  facet: Facet | undefined,
): ElementScopes | undefined => {
  if (!relation || !at) return undefined;
  const leaf = facet && facetElementLeaf(scope.at, facet, ctx.surfaceOpts);
  // The facet's column stands in for the elements' own, or joins them where it is one relation past
  // the list (`orders.region.code`).
  const columns = [...describeScopeFields(at, ctx.surfaceOpts), ...compact([leaf])];
  const readable = Object.values(keyBy(columns, (f) => f.name));
  const decoration = scopedDecoration(scope.decoration, relation.mapName, relation.modelName);
  const facets = decoration ? describeFacets(at, decoration, ctx.surfaceOpts) : [];
  // A new row starts on the first field: the value column of the custom field picked.
  const valueField =
    facet && typedValueFieldFor(scope.at, facet, (node as Rec).condition as Condition | undefined);
  const scopeOf = (offered: BuilderField[], recognizedDecoration: Scope['decoration']): Scope => ({
    at,
    fields: partition(
      withSourcedRelations(at, withFacetsFirst(offered, readable), ctx.surfaceOpts),
      (f) => f.name === valueField,
    ).flat(),
    decoration: recognizedDecoration,
    isInPreset: scope.isInPreset,
    ancestors: [...scope.ancestors, scope],
  });
  return {
    faceted: scopeOf(facets, decoration),
    plain: scopeOf(
      facets.filter((f) => !f.seed),
      decoration && withoutFacets(decoration),
    ),
  };
};
