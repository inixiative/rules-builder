import type { Condition, FieldKind } from '@inixiative/json-rules';
import type { BuilderField } from '../../schema/surface';
import type { Ctx, Rec } from './context';
import type { PickOption } from './controls';
import { targetIssues } from './issues';
import { entryType, prefixedOptions, type Scope, scopeLabel } from './scope';

/** Value locations a `path` may name — the current row as `$.`, then each enclosing
 *  scope. A path names a value, so relations and lists are not offered; a ref is offered
 *  only where it is the field's own type (an enum: its own enum) and every target takes the
 *  comparison (json-rules `validateRule` — toPrisma reaches only the current row's
 *  columns). A scope with nothing to offer is left out. */
export const pathChoices = (
  scope: Scope,
  ctx: Ctx,
  rec: Rec,
  field: { frame: Scope; name: string; kind: FieldKind } | undefined,
) => {
  const { value: _v, bind: _b, ...rule } = rec;
  const fits = (frame: Scope, f: BuilderField, ref: string): boolean => {
    if (field) {
      if (f.kind !== field.kind) return false;
      if (f.kind === 'Enum' && entryType(frame, f.name) !== entryType(field.frame, field.name))
        return false;
    }
    return !targetIssues(scope, { ...rule, path: ref } as Condition, ctx).some((issue) =>
      issue.path.endsWith('.path'),
    );
  };
  const scopes = [scope, ...[...scope.ancestors].reverse()]
    .map((frame, i) => {
      const prefix = `${'$'.repeat(i + 1)}.`;
      const fields = frame.fields.filter(
        (f) =>
          f.selectable !== false &&
          !f.relation &&
          !f.isList &&
          !f.seed &&
          fits(frame, f, `${prefix}${f.name}`),
      );
      return { prefix, label: scopeLabel(frame, ctx), options: prefixedOptions(fields, prefix) };
    })
    .filter((s) => s.options.length > 0);
  const value = rec.path as string | undefined;
  const options: PickOption[] = [];
  if (value && !scopes.some((group) => group.options.some((option) => option.value === value))) {
    options.push({ value, label: value });
  }
  return { value, scopes, options };
};
