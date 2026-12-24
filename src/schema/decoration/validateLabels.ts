import { fieldOf, modelOf, own } from '@inixiative/field-map';
import { getLensRoot, type LensFieldMap, relationTargetOf } from '@inixiative/json-rules';
import { isEmptyObject } from 'es-toolkit';
import type { DecorationLabels, FieldDecor } from '../decor';
import { describeFieldPath, type LensView, viewRoot } from '../surface';
import type { Model } from './facetPath';

type Maps = Record<string, LensFieldMap>;

const pathViolations = (view: LensView, path: string): string[] => {
  const described = describeFieldPath(viewRoot(view), path);
  const last = described?.hops.at(-1);
  if (!described || !last) return [`labels.paths['${path}'] does not resolve against the lens`];
  if (described.jsonSubPath.length)
    return [
      `labels.paths['${path}'] points below a Json column ('${last.field}') — decorate the column instead`,
    ];
  if (last.anchorPath === path) return [];
  return [`labels.paths['${path}'] is not in canonical dotted form ('${last.anchorPath}')`];
};

/** Whether `fields` can be read from a model one after the other, each but the last a relation. */
const isFieldChain = (
  maps: Maps,
  { mapName, modelName }: Model,
  [field, ...rest]: string[],
): boolean => {
  const entry = fieldOf(own(maps, mapName), modelName, field);
  if (!entry || !rest.length) return entry !== undefined;
  const target = relationTargetOf(entry, mapName);
  return target !== null && isFieldChain(maps, target, rest);
};

/** A key names a model, `Model` or `map:Model`, then the fields it reads from there. One whose map
 *  or bare model the lens does not have is left alone. */
const modelKeyViolations = (maps: Maps, key: string, decor: FieldDecor): string[] => {
  const [head, ...fields] = key.split('.');
  if (!fields.length) {
    if (isEmptyObject(decor?.values ?? {})) return [];
    return [
      `labels.models['${key}'] sets 'values' on a 0-hop model key — put 'values' on a field key instead`,
    ];
  }
  const models = Object.keys(maps).flatMap((mapName) => {
    if (head.startsWith(`${mapName}:`))
      return { mapName, modelName: head.slice(mapName.length + 1) };
    return modelOf(maps[mapName], head) ? { mapName, modelName: head } : [];
  });
  if (!models.length || models.some((model) => isFieldChain(maps, model, fields))) return [];
  return [`labels.models['${key}'] does not match a field chain on model '${head}'`];
};

/** What is wrong with a decoration's labels: keys that name no field, or name it in a spelling that
 *  is never looked up. */
export const validateLabels = (view: LensView, labels: DecorationLabels | undefined): string[] => {
  const { maps } = getLensRoot(view.lens);
  return [
    ...Object.keys(labels?.paths ?? {}).flatMap((path) => pathViolations(view, path)),
    ...Object.entries(labels?.models ?? {}).flatMap(([key, decor]) =>
      modelKeyViolations(maps, key, decor),
    ),
  ];
};
