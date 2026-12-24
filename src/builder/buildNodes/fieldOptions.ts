import type { BuilderField } from '../../schema/surface';
import type { Ctx } from './context';
import type { PickOption, ScopeOption } from './controls';
import { type Scope, scopeLabel } from './scope';

/** Scalars, enums, json, and list relations are directly rule-able; a to-one
 *  relation is not (you traverse it via a dotted path or its own array node). */
const selectableFields = (fields: BuilderField[]): BuilderField[] =>
  fields.filter((f) => f.selectable !== false && (f.isList || !f.relation));

export const fieldOptions = (fields: BuilderField[], prefix = ''): PickOption[] =>
  fields.map((f) => ({ value: `${prefix}${f.name}`, label: f.label, icon: f.icon }));

export const scopeFieldOptions = (scope: Scope): PickOption[] =>
  fieldOptions(selectableFields(scope.fields));

/** Enclosing scopes a prefixed `field` may name, nearest first. A hoisted facet
 *  seeds a whole bare-field node, so it is never offered under a prefix. */
export const enclosingScopes = (scope: Scope, ctx: Ctx): ScopeOption[] | undefined => {
  if (scope.ancestors.length === 0) return undefined;
  return [...scope.ancestors].reverse().map((frame, i) => {
    const prefix = `${'$'.repeat(i + 2)}.`;
    const fields = selectableFields(frame.fields).filter((f) => !f.seed);
    return { prefix, label: scopeLabel(frame, ctx), options: fieldOptions(fields, prefix) };
  });
};
