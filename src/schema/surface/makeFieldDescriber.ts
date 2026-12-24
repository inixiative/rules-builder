import { own } from '@inixiative/field-map';
import { type FieldMapEntry, relationTargetOf } from '@inixiative/json-rules';
import { hopDecor } from '../decor';
import type { BuilderField } from './builderField';
import { fieldKindOf } from './fieldKindOf';
import { arrayOperators, operatorsForKind, presenceOperators } from './operatorSets';
import { mergeOptionLabels } from './optionLabels';
import type { SurfaceOptions } from './surfaceOptions';
import { anchorHopsOf, type ViewAt, type ViewVisit } from './view';

/** Describes one field of a scope at a time, as the lens shows it there. */
export const makeFieldDescriber = (
  scope: ViewAt,
  { mapName, model }: Pick<ViewVisit, 'mapName' | 'model'>,
  opts: SurfaceOptions,
) => {
  const { labels } = opts;
  const hopsAbove = labels ? anchorHopsOf(scope) : [];
  return (name: string, entry: FieldMapEntry): BuilderField => {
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
  };
};
