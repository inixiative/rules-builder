import { own } from '@inixiative/field-map';

export type Decor = { label?: string; icon?: string };

export type FieldDecor = Decor & {
  /** Enum or sourced value decor for this field, keyed by option value. */
  values?: Record<string, Decor>;
};

export type DecorationLabels = {
  /** Model-rooted decor (0, 1, or N hops from a model — reusable across lenses and visits):
   *  - 0 hops (`'map:Model'` / `'Model'`): retags the anchor group, enclosing scopes, and relation hops
   *  - 1 hop (`'map:Model.field'` / `'Model.field'`): labels a model's field wherever it appears
   *  - N hops (`'map:Model.rel.field'` / `'Model.rel.field'`): labels and compacts a multi-hop suffix */
  models?: Record<string, FieldDecor>;
  /** Anchor-rooted decor, keyed by exact canonical dotted path from the lens anchor (`'name'`,
   *  `'orders'`, `'data.submission'`, `'orders.account.name'`, `'salesforce:Contact.arr'`).
   *  Wins over `models` and compacts all hops from the anchor through that position. Validated
   *  against the lens by `validateDecoration`. */
  paths?: Record<string, FieldDecor>;
};

export type PathHop = {
  mapName: string;
  model: string;
  field: string;
};

type ResolvedHopDecor = {
  label?: string;
  icon?: string;
  valueLabels?: Record<string, string>;
  /** Earliest hop index in `hops` compacted by the matched `label` (`hopIndex` when undecorated). */
  spanStartIndex: number;
};

/** The label/icon for a model (or bridge target), keyed `map:Model` or `Model`.
 *  `map:Model` beats bare `Model` independently for `label` and `icon`. */
export const modelDecor = (
  labels: DecorationLabels | undefined,
  mapName: string,
  modelName: string,
): Decor => {
  const models = labels?.models ?? undefined;
  const qualified = own(models, `${mapName}:${modelName}`);
  const bare = own(models, modelName);
  const label = qualified?.label ?? bare?.label;
  const icon = qualified?.icon ?? bare?.icon;
  return {
    ...(label !== undefined ? { label } : {}),
    ...(icon !== undefined ? { icon } : {}),
  };
};

/**
 * The one hop-decor resolver shared by `describeScopeFields`, `describeFieldPath`,
 * `describeFacets`, and `lensScopeSurface`.
 *
 * Given the hops from the lens anchor and target `hopIndex`, checks candidates from
 * longest/most-specific to shortest in a single pass (own-property only):
 * 1. `paths[anchorPath]` (compacts hops `0..hopIndex`)
 * 2. `models['map:Model.suffix']`, then `models['Model.suffix']` for `start = 0..hopIndex`
 *    (compacts hops `start..hopIndex`, longest suffix first)
 * 3. `models['map:Target']`, then `models['Target']` for relation hops (1-hop span)
 *
 * `label`, `icon`, and each entry of `values` resolve independently (first writer wins).
 * Only a matched `label` determines `spanStartIndex` — an icon-only or values-only entry
 * never compacts ancestor hops.
 */
export const hopDecor = (
  labels: DecorationLabels | undefined,
  hops: readonly PathHop[],
  hopIndex: number,
  relation?: { mapName: string; modelName: string },
  includeValues = false,
): ResolvedHopDecor => {
  if (!labels || hopIndex < 0 || hopIndex >= hops.length) return { spanStartIndex: hopIndex };
  const paths = labels.paths ?? undefined;
  const models = labels.models ?? undefined;
  if (!paths && !models) return { spanStartIndex: hopIndex };

  let label: string | undefined;
  let spanStartIndex = hopIndex;
  let icon: string | undefined;
  let valueLabels: Record<string, string> | undefined;

  const apply = (decor: FieldDecor | undefined, startHopIndex: number, withValues: boolean) => {
    if (!decor) return;
    if (label === undefined && decor.label !== undefined) {
      label = decor.label;
      spanStartIndex = startHopIndex;
    }
    if (icon === undefined && decor.icon !== undefined) {
      icon = decor.icon;
    }
    if (withValues && decor.values) {
      for (const [value, valueDecor] of Object.entries(decor.values)) {
        if (
          valueDecor?.label !== undefined &&
          (!valueLabels || !Object.hasOwn(valueLabels, value))
        ) {
          valueLabels ??= {};
          Object.defineProperty(valueLabels, value, {
            value: valueDecor.label,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
    }
  };

  const done = () => !includeValues && label !== undefined && icon !== undefined;

  // Build suffixes right-to-left once; index 0 is the full anchorPath.
  const suffixes = new Array<string>(hopIndex + 1);
  suffixes[hopIndex] = hops[hopIndex].field;
  for (let i = hopIndex - 1; i >= 0; i--) {
    suffixes[i] = `${hops[i].field}.${suffixes[i + 1]}`;
  }

  if (paths) {
    apply(own(paths, suffixes[0]), 0, includeValues);
  }

  if (models && !done()) {
    for (let start = 0; start <= hopIndex && !done(); start++) {
      const origin = hops[start];
      const suffix = suffixes[start];
      apply(own(models, `${origin.mapName}:${origin.model}.${suffix}`), start, includeValues);
      if (done()) break;
      apply(own(models, `${origin.model}.${suffix}`), start, includeValues);
    }

    if (relation && (label === undefined || icon === undefined)) {
      apply(own(models, `${relation.mapName}:${relation.modelName}`), hopIndex, false);
      apply(own(models, relation.modelName), hopIndex, false);
    }
  }

  return {
    ...(label !== undefined ? { label } : {}),
    ...(icon !== undefined ? { icon } : {}),
    ...(valueLabels !== undefined ? { valueLabels } : {}),
    spanStartIndex,
  };
};
