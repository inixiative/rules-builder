import type { Condition } from '@inixiative/json-rules';
import { withComparison } from '../../core/comparison';
import { type BuilderField, visitOf } from '../../schema/surface';
import type { Rec } from './context';
import type { PickOption } from './controls';
import { fieldOptions } from './fieldOptions';
import { targetIssues } from './issues';
import type { LeafColumn } from './leafColumn';
import type { NodeSite } from './nodeSite';
import { type Scope, scopeLabel } from './scope';

/** The declared type a field carries in its frame's visit (an enum's type name). */
const entryType = (frame: Scope, name: string): string | undefined => {
  const visit = visitOf(frame.at);
  return visit && Object.hasOwn(visit.fields, name) ? visit.fields[name].type : undefined;
};

/** A leaf whose column is unknown compares with a field of any type. */
const isSameType = (frame: Scope, field: BuilderField, column: LeafColumn): boolean => {
  if (!column.declared || !column.frame) return true;
  if (field.kind !== column.declared.kind) return false;
  return (
    field.kind !== 'Enum' ||
    entryType(frame, field.name) === entryType(column.frame, column.declared.name)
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
    !targetIssues(site, withComparison(rec, { path }) as Condition).some((issue) =>
      issue.path.endsWith('.path'),
    );
  const scopes = [scope, ...[...scope.ancestors].reverse()]
    .map((frame, i) => {
      const prefix = `${'$'.repeat(i + 1)}.`;
      const fields = frame.fields.filter(
        (f) =>
          f.selectable !== false &&
          !f.relation &&
          !f.isList &&
          !f.seed &&
          isSameType(frame, f, column) &&
          everyTargetTakes(`${prefix}${f.name}`),
      );
      return { prefix, label: scopeLabel(frame, ctx), options: fieldOptions(fields, prefix) };
    })
    .filter((s) => s.options.length > 0);
  const isOffered = scopes.some((s) => s.options.some((option) => option.value === value));
  const options: PickOption[] = value && !isOffered ? [{ value, label: value }] : [];
  return { value, scopes, options };
};
