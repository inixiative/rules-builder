import type { Condition } from '@inixiative/json-rules';
import { partition } from 'es-toolkit';
import {
  consumedTopFields,
  describeFacets,
  type Facet,
  facetElementLeaf,
  scopedDecoration,
  typedValueFieldFor,
} from '../../schema/decoration';
import { describeScopeFields } from '../../schema/surface';
import type { Rec } from './context';
import type { ListColumn } from './listColumn';
import type { NodeSite } from './nodeSite';
import type { Scope } from './scope';

/** What an array rule's `condition` and `filter` see: the related model as the lens shows it at the
 *  relation's path, with only the relations turned on there. */
export const elementScopeOf = (
  { node, scope, ctx }: NodeSite,
  { name, relation, elementsAt: at }: ListColumn,
  facet: Facet | undefined,
): Scope | undefined => {
  if (!relation || !at) return undefined;
  const leaf = facet && facetElementLeaf(scope.at, facet, ctx.surfaceOpts);
  const columns = describeScopeFields(at, ctx.surfaceOpts).map((f) =>
    f.name === leaf?.name ? { ...f, ...leaf } : f,
  );
  const decoration = scopedDecoration(ctx.decoration, relation.mapName, relation.modelName);
  const consumed = decoration && consumedTopFields(decoration);
  const fields = decoration
    ? [
        ...describeFacets(at, decoration, ctx.surfaceOpts),
        ...columns.filter((f) => !consumed?.has(f.name)),
      ]
    : columns;
  // A new row starts on the first field: the value column of the custom field picked.
  const valueField =
    facet && typedValueFieldFor(scope.at, facet, (node as Rec).condition as Condition | undefined);
  return {
    at,
    fields: partition(fields, (f) => f.name === valueField).flat(),
    decoration,
    ancestors: [...scope.ancestors, scope],
    via: name,
  };
};
