import type { BuilderField } from './builderField';
import { builderFieldAt } from './builderFieldAt';
import type { SurfaceOptions } from './surfaceOptions';
import { type ViewAt, visitOf } from './view';

/** The column a to-one relation is joined on, where a source gives the rows to pick from. */
const sourcedKeyOf = (
  scope: ViewAt,
  { name, label, icon, relation, isList, seed }: BuilderField,
  opts: SurfaceOptions,
): BuilderField | undefined => {
  if (!relation || isList || seed) return undefined;
  const [key, ...compound] = visitOf(scope)?.fields[name]?.toFields ?? [];
  if (!key || compound.length) return undefined;
  const column = builderFieldAt(scope, `${name}.${key}`, opts);
  return column?.options && { ...column, label, icon };
};

/** What a rule may start on at a scope: its fields, and each to-one relation picked by name
 *  (`team.id` as "Team"), where its key has a source. A facet for the key, or for the relation,
 *  stands instead. */
export const withSourcedRelations = (
  scope: ViewAt,
  fields: BuilderField[],
  opts: SurfaceOptions = {},
): BuilderField[] => {
  const offered = new Set(fields.map(({ name }) => name));
  return fields.flatMap((field) => {
    const key = sourcedKeyOf(scope, field, opts);
    return key && !offered.has(key.name) ? [field, key] : [field];
  });
};
