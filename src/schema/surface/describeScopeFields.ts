import {
  type ArrayOperator,
  type DateOperator,
  type Operator,
  relationTargetOf,
} from '@inixiative/json-rules';
import { hopDecor, type PathHop } from '../decor';
import { anchorHopsOf } from './anchorHopsOf';
import type { BuilderField } from './builderField';
import { fieldKindOf } from './fieldKindOf';
import { arrayOperators, fieldAndDateOperators } from './operatorSets';
import { mergeOptionLabels } from './optionLabels';
import type { SurfaceOptions } from './surfaceOptions';
import { anchorPathOf, type ViewAt, visitOf } from './view';

/** The selectable fields at one scope of a view — exactly what the lens shows on that path.
 *  Field, relation, icon, and value decor resolve through {@link DecorationLabels}:
 *  `paths[anchorPath]` → longest model-rooted suffix in `models` → target model in `models`. */
export const describeScopeFields = (scope: ViewAt, opts: SurfaceOptions = {}): BuilderField[] => {
  const visit = visitOf(scope);
  if (!visit) return [];
  const hops: PathHop[] | undefined = opts.labels ? [...anchorHopsOf(scope)] : undefined;
  const targetIndex = hops ? hops.length : 0;
  // why: json-rules takes a guarded exclusion on the row's own columns only
  const positive = opts.positive && anchorPathOf(scope) ? 'strict' : opts.positive;
  const out: BuilderField[] = [];
  for (const [name, entry] of Object.entries(visit.fields)) {
    const relation = relationTargetOf(entry, visit.mapName) ?? undefined;
    const isList = entry.isList === true;
    const kind = fieldKindOf(entry);
    let decor: ReturnType<typeof hopDecor> | undefined;
    if (hops && opts.labels) {
      hops[targetIndex] = { mapName: visit.mapName, model: visit.model, field: name };
      decor = hopDecor(opts.labels, hops, targetIndex, relation, !relation);
    }

    const operators = relation
      ? {
          field: [] as Operator[],
          date: [] as DateOperator[],
          array: isList ? arrayOperators(opts.targets, positive) : [],
        }
      : {
          ...fieldAndDateOperators(kind, opts.targets, positive),
          array: [] as ArrayOperator[],
        };

    out.push({
      name,
      label: decor?.label ?? name,
      icon: decor?.icon,
      kind,
      isList,
      isBridge: entry.kind === 'bridge',
      relation,
      operators,
      options: entry.options,
      groupBy: entry.groupBy,
      enumValues: entry.options?.map((o) => o.value) ?? entry.values,
      enumLabels: relation ? undefined : mergeOptionLabels(entry.options, decor?.valueLabels),
      acceptsSubPath: kind === 'Json',
    });
  }
  return out;
};
