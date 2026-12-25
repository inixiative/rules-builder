import { compact, differenceBy } from 'es-toolkit';
import type { BuilderField } from './builderField';
import { builderFieldAt } from './builderFieldAt';
import { describeFieldPath } from './describeFieldPath';
import type { SurfaceOptions } from './surfaceOptions';
import { type ViewAt, viewAt, visitOf } from './view';

/** The key a to-one relation is joined on, where a source gives the rows to pick from. An enum key
 *  has `options` with no source: its own `values`, which the column joined to it offers already. */
const sourcedKeyOf = (
  scope: ViewAt,
  { name, relation, isList }: BuilderField,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  if (!relation || isList) return undefined;
  const related = visitOf(viewAt(scope, name))?.fields;
  const key = visitOf(scope)?.fields[name]?.toFields?.find(
    (column) => related?.[column]?.options && related[column].kind !== 'enum',
  );
  if (!key) return undefined;
  const path = `${name}.${key}`;
  const field = builderFieldAt(scope, path, opts);
  const described = describeFieldPath(scope, path, opts.labels);
  if (!field || !described) return undefined;
  const { labels, spans } = described;
  return { ...field, label: labels[0], icon: spans[0].icon, isRelationKey: true };
};

/** What a rule may start on at a scope: its fields, then each to-one relation picked by name
 *  (`team.id` as "Team"), where its key has a source. A facet for the key, or for the relation, is
 *  offered in its place. */
export const withSourcedRelations = (
  scope: ViewAt,
  fields: BuilderField[],
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const keys = compact(fields.map((field) => sourcedKeyOf(scope, field, opts)));
  return [...fields, ...differenceBy(keys, fields, ({ name }) => name)];
};
