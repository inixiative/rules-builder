import type { Condition } from '@inixiative/json-rules';
import { groupChildren, groupOperator } from '../../core/tree';
import { optionsInPartition } from '../partition';
import { type ViewAt, visitOf } from '../surface';
import { collectionSingleHop, resolvePath } from './facetPath';
import { leadingWhereCount } from './identity';
import { isPreset } from './preset';
import { selectorClauseAt } from './selectorClause';
import type { Facet } from './types';

type ResolvedTypedValue = {
  targetAt: ViewAt;
  elementLeaf?: string;
  keyBy: string;
  types: Record<string, string>;
};

export const resolveTypedValue = (scope: ViewAt, facet: Facet): ResolvedTypedValue | undefined => {
  if (!facet.typedValue || !facet.selectors?.length || isPreset(facet)) return undefined;
  if (!Object.keys(facet.typedValue.types).length) return undefined;
  const resolved = resolvePath(scope, facet.path);
  if (resolved?.kind !== 'collection' || !collectionSingleHop(resolved)) return undefined;
  if (resolved.elementLeaf?.includes('.')) return undefined;
  return {
    targetAt: resolved.targetAt,
    elementLeaf: resolved.elementLeaf,
    keyBy: facet.typedValue.keyBy,
    types: facet.typedValue.types,
  };
};

export const matchesValueField = (field: string, name: string): boolean =>
  field === name || field.startsWith(`${name}.`);

export const activeTypedValueField = (
  tv: ResolvedTypedValue,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const conds =
    condition && groupOperator(condition) === 'all' ? (groupChildren(condition) ?? []) : [];
  const start = condition ? leadingWhereCount(facet, condition) : 0;
  for (const selector of facet.selectors ?? []) {
    const clause = conds.find(
      (_c, i) => i >= start && selectorClauseAt(facet, conds, i) === selector.field,
    ) as { operator?: string; value?: unknown } | undefined;
    if (clause?.operator !== 'equals' || clause.value == null) continue;
    const leaf = resolvePath(tv.targetAt, selector.field);
    const entry = leaf?.kind === 'leaf' ? visitOf(leaf.owner)?.fields[leaf.field] : undefined;
    const axis = entry?.groupBy?.indexOf(tv.keyBy) ?? -1;
    if (axis < 0 || !entry) continue;
    const siblings = conds.filter((c) => c !== clause);
    const option = optionsInPartition(
      entry.options ?? [],
      selector.field,
      entry.groupBy ?? [],
      siblings,
    ).find((o) => String(o.value) === String(clause.value));
    const key = option?.groups?.[axis];
    const mapped = key !== undefined && Object.hasOwn(tv.types, key) ? tv.types[key] : undefined;
    if (mapped) return mapped;
  }
  return tv.elementLeaf;
};

/** The active element value field a collection facet compares under `condition`
 *  (the node's own block): the typed value field chosen through
 *  {@link Facet.typedValue} from the picked selector option, else the facet
 *  path's own value field. `undefined` when `typedValue` is unset or does not
 *  apply. */
export const typedValueFieldFor = (
  scope: ViewAt,
  facet: Facet,
  condition: Condition | undefined,
): string | undefined => {
  const tv = resolveTypedValue(scope, facet);
  return tv ? activeTypedValueField(tv, facet, condition) : undefined;
};
