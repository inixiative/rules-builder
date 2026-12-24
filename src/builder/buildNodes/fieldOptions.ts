import type { BuilderField } from '../../schema/surface';
import type { Ctx } from './context';
import type { PickOption, ScopeOption } from './controls';
import { type Scope, scopeLabel } from './scope';

/** Scalars, enums, json, and list relations are directly rule-able; a to-one
 *  relation is not (you traverse it via a dotted path or its own array node), and
 *  `positive` refuses every rule on a list. */
const isRuleable = (f: BuilderField, { surfaceOpts }: Ctx): boolean =>
  f.selectable !== false && (f.isList ? !surfaceOpts.positive : !f.relation);

export const fieldOptions = (fields: BuilderField[], prefix = ''): PickOption[] =>
  fields.map((f) => ({ value: `${prefix}${f.name}`, label: f.label, icon: f.icon }));

export const scopeFieldOptions = (scope: Scope, ctx: Ctx): PickOption[] =>
  fieldOptions(scope.fields.filter((f) => isRuleable(f, ctx)));

/** The scopes a `$`-prefixed name may read, the current row's first, each with the fields `offers`
 *  keeps there. */
export const scopeOptions = (
  scope: Scope,
  ctx: Ctx,
  offers: (field: BuilderField, namedScope: Scope, prefix: string) => boolean,
): ScopeOption[] =>
  [scope, ...[...scope.ancestors].reverse()].map((namedScope, i) => {
    const prefix = `${'$'.repeat(i + 1)}.`;
    const fields = namedScope.fields.filter((f) => offers(f, namedScope, prefix));
    return { prefix, label: scopeLabel(namedScope, ctx), options: fieldOptions(fields, prefix) };
  });

/** Enclosing scopes a prefixed `field` may name, nearest first. A hoisted facet
 *  seeds a whole bare-field node, so it is never offered under a prefix. */
export const enclosingScopeOptions = (scope: Scope, ctx: Ctx): ScopeOption[] | undefined =>
  scope.ancestors.length
    ? scopeOptions(scope, ctx, (f) => isRuleable(f, ctx) && !f.seed).slice(1)
    : undefined;
