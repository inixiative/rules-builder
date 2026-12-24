import type { Condition } from '@inixiative/json-rules';
import { withValueSource } from '../../core/valueSource';
import { type BuilderField, describeFieldPath, isValueColumn } from '../../schema/surface';
import type { Rec } from './context';
import type { PickOption } from './controls';
import { scopeOptions } from './fieldOptions';
import { targetIssues } from './issues';
import type { LeafColumn } from './leafColumn';
import type { NodeSite } from './nodeSite';
import type { Scope } from './scope';

/** The type a column is declared as, which names an enum column's enum. */
const declaredType = (namedScope: Scope, name: string): string | undefined =>
  describeFieldPath(namedScope.at, name)?.hops.at(-1)?.entry.type;

/** A leaf whose column is unknown compares with a field of any type. */
const isSameType = (namedScope: Scope, field: BuilderField, column: LeafColumn): boolean => {
  if (!column.declaredField || !column.namedScope) return true;
  if (field.kind !== column.declaredField.kind) return false;
  return (
    field.kind !== 'Enum' ||
    declaredType(namedScope, field.name) ===
      declaredType(column.namedScope, column.declaredField.name)
  );
};

/** Value locations a `path` may name — the current row as `$.`, then each enclosing
 *  scope. A path names a value, so relations and lists are not offered; a ref is offered
 *  only where it is the field's own type (an enum: its own enum) and every target takes the
 *  comparison (json-rules `validateRule` — toPrisma reaches only the current row's
 *  columns). A scope with nothing to offer is left out. */
export const pathChoices = (site: NodeSite, column: LeafColumn) => {
  const { scope, ctx } = site;
  const rec = site.node as Rec;
  const value = rec.path as string | undefined;
  const everyTargetTakes = (path: string): boolean =>
    !targetIssues(site, withValueSource(rec, { path }) as Condition).some((issue) =>
      issue.path.endsWith('.path'),
    );
  const scopes = scopeOptions(
    scope,
    ctx,
    (f, namedScope, prefix) =>
      f.selectable !== false &&
      isValueColumn(f) &&
      isSameType(namedScope, f, column) &&
      everyTargetTakes(`${prefix}${f.name}`),
  ).filter((s) => s.options.length > 0);
  const isOffered = scopes.some((s) => s.options.some((option) => option.value === value));
  const options: PickOption[] = value && !isOffered ? [{ value, label: value }] : [];
  return { value, scopes, options };
};
