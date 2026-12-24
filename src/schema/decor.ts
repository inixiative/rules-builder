import { own } from '@inixiative/field-map';
import { isUndefined, omitBy } from 'es-toolkit';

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
  return omitBy({ label, icon }, isUndefined);
};

type HopDecor = Decor & {
  /** Labels by option value. */
  valueLabels: Record<string, string>;
  /** The earliest hop `label` stands for: the last hop itself, unless a longer key matched. */
  spanStartIndex: number;
};

const suffixFrom = (hops: readonly PathHop[], start: number): string =>
  hops
    .slice(start)
    .map(({ field }) => field)
    .join('.');

/**
 * The decor of the last of `hops`, which start at the lens anchor. Keys are tried most specific
 * first, own properties only:
 * 1. `paths[anchorPath]`, which stands for every hop
 * 2. `models['map:Model.suffix']`, then `models['Model.suffix']`, longest suffix first, which stand
 *    for the hops from that model on
 * 3. `models['map:Target']`, then `models['Target']`, for a relation
 *
 * `label`, `icon` and each value's label are found apart, so an entry with only an icon stands for no
 * hop above it.
 */
export const hopDecor = (
  labels: DecorationLabels | undefined,
  hops: readonly PathHop[],
  relation?: { mapName: string; modelName: string },
): HopDecor => {
  const models = labels?.models ?? undefined;
  const lastIndex = hops.length - 1;
  const matches: { decor?: FieldDecor; start: number }[] = [
    { decor: own(labels?.paths ?? undefined, suffixFrom(hops, 0)), start: 0 },
    ...hops.flatMap(({ mapName, model }, start) => {
      const suffix = `${model}.${suffixFrom(hops, start)}`;
      return [
        { decor: own(models, `${mapName}:${suffix}`), start },
        { decor: own(models, suffix), start },
      ];
    }),
  ];
  if (relation) {
    const decor = modelDecor(labels, relation.mapName, relation.modelName);
    matches.push({ decor, start: lastIndex });
  }

  const labelled = matches.find(({ decor }) => decor?.label !== undefined);
  let valueLabels: Record<string, string> = {};
  for (const { decor } of matches)
    for (const [value, valueDecor] of Object.entries(decor?.values ?? {}))
      if (valueDecor?.label !== undefined)
        valueLabels = { [value]: valueDecor.label, ...valueLabels };

  return {
    label: labelled?.decor?.label,
    icon: matches.find(({ decor }) => decor?.icon !== undefined)?.decor?.icon,
    valueLabels,
    spanStartIndex: labelled?.start ?? lastIndex,
  };
};
