import type { BuilderField } from './builderField';
import { describeScopeFields } from './describeScopeFields';
import type { SurfaceOptions } from './surfaceOptions';
import { type ViewAt, viewAt } from './view';

/** A field one row of a scope gives, and its path from the scope. */
export type RowField = { path: string; field: BuilderField };

/** What one row of a scope gives: its own fields, and those of each to-one relation the lens turns
 *  on below it. A list stays one field, since its elements are rows of their own. */
export const describeRowFields = (scope: ViewAt, opts?: SurfaceOptions): RowField[] =>
  describeScopeFields(scope, opts).flatMap((field) => {
    if (!field.relation || field.isList) return [{ path: field.name, field }];
    return describeRowFields(viewAt(scope, field.name), opts).map((below) => ({
      ...below,
      path: `${field.name}.${below.path}`,
    }));
  });
