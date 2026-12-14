import { own } from '@inixiative/field-map';

export type Decor = { label?: string; icon?: string };

export type FieldDecor = Decor & {
  /** Enum or sourced value decor for this field, keyed by option value. */
  values?: Record<string, Decor>;
};

export type DecorationLabels = {
  /** Map decor — `"salesforce"`. (Reserved.) */
  maps?: Record<string, Decor>;
  /** Model decor, keyed `map:Model` or `Model` — retags the anchor group, enclosing scopes,
   *  and relation fields when no more specific path or field decor names the relation. */
  models?: Record<string, Decor>;
  /** Structural field decor, keyed `map:Model.field` or `Model.field`. Applies to every visit
   *  of that model's field unless overridden by `paths`. */
  fields?: Record<string, FieldDecor>;
  /** Positional field decor, keyed by dotted path from the lens anchor (`'name'`,
   *  `'account.industry'`, `'orders.account.name'`). Wins over `fields` and `models`. */
  paths?: Record<string, FieldDecor>;
};

type ResolvedFieldDecor = {
  label?: string;
  icon?: string;
  valueLabels?: Record<string, string>;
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
 * The one field-decor resolver shared by `describeScopeFields`, `describeFieldPath`,
 * `describeFacets`, and `lensScopeSurface`.
 *
 * Each property (`label`, `icon`, and each entry of `values`) resolves independently,
 * own-property only, in order:
 * 1. `paths[anchorPath]` (exact position from the lens anchor)
 * 2. `fields['map:Model.field']`
 * 3. `fields['Model.field']`
 * 4. `models` for the target model (relation fields only, `map:Model` before `Model`)
 */
export const decorOfField = (
  labels: DecorationLabels | undefined,
  anchorPath: string,
  mapName: string,
  modelName: string,
  field: string,
  relation?: { mapName: string; modelName: string },
): ResolvedFieldDecor => {
  if (!labels) return {};
  const paths = labels.paths ?? undefined;
  const fields = labels.fields ?? undefined;
  const byPath = own(paths, anchorPath);
  const byQualifiedField = own(fields, `${mapName}:${modelName}.${field}`);
  const byBareField = own(fields, `${modelName}.${field}`);
  const byTarget = relation ? modelDecor(labels, relation.mapName, relation.modelName) : undefined;

  const label = byPath?.label ?? byQualifiedField?.label ?? byBareField?.label ?? byTarget?.label;
  const icon = byPath?.icon ?? byQualifiedField?.icon ?? byBareField?.icon ?? byTarget?.icon;

  let valueLabels: Record<string, string> | undefined;
  for (const source of [byBareField?.values, byQualifiedField?.values, byPath?.values]) {
    if (!source) continue;
    for (const [value, decor] of Object.entries(source)) {
      if (decor?.label !== undefined) {
        valueLabels ??= {};
        Object.defineProperty(valueLabels, value, {
          value: decor.label,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
  }

  return {
    ...(label !== undefined ? { label } : {}),
    ...(icon !== undefined ? { icon } : {}),
    ...(valueLabels !== undefined ? { valueLabels } : {}),
  };
};
