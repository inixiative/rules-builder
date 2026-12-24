import { own } from '@inixiative/field-map';
import { relationTargetOf } from '@inixiative/json-rules';
import { hopDecor } from '../decor';
import type { BuilderField } from './builderField';
import { fieldKindOf } from './fieldKindOf';
import { arrayOperators, operatorsForKind, presenceOperators } from './operatorSets';
import { mergeOptionLabels } from './optionLabels';
import type { SurfaceOptions } from './surfaceOptions';
import { anchorHopsOf, type ViewAt, visitOf } from './view';

/** The selectable fields at one scope of a view — exactly what the lens shows on that path.
 *  Field, relation, icon, and value decor resolve through {@link DecorationLabels}:
 *  `paths[anchorPath]` → longest model-rooted suffix in `models` → target model in `models`. */
export const describeScopeFields = (scope: ViewAt, opts: SurfaceOptions = {}): BuilderField[] => {
  const visit = visitOf(scope);
  if (!visit) return [];
  const { mapName, model, fields } = visit;
  const { labels } = opts;
  const hopsAbove = labels ? anchorHopsOf(scope) : [];
  return Object.entries(fields).map(([name, entry]) => {
    const relation = relationTargetOf(entry, mapName) ?? undefined;
    const isList = entry.isList === true;
    const kind = fieldKindOf(entry);
    const decor = hopDecor(labels, [...hopsAbove, { mapName, model, field: name }], relation);
    const options = entry.options?.map((option) => {
      const label = own(decor.valueLabels, option.value);
      return label === undefined ? option : { ...option, label };
    });
    return {
      name,
      label: decor.label ?? name,
      icon: decor.icon,
      kind,
      isList,
      isBridge: entry.kind === 'bridge',
      relation,
      operators: relation
        ? { field: [], date: [], array: isList ? arrayOperators(opts) : [] }
        : { ...operatorsForKind(kind, scope, opts), array: isList ? presenceOperators(opts) : [] },
      options,
      groupBy: entry.groupBy,
      enumValues: entry.options?.map((option) => option.value) ?? entry.values,
      enumLabels: relation ? undefined : mergeOptionLabels(entry.options, decor.valueLabels),
      acceptsSubPath: kind === 'Json',
    };
  });
};
