import { last } from 'es-toolkit';
import {
  type BuilderField,
  describeScopeFields,
  type SurfaceOptions,
  type ViewAt,
  viewAt,
} from '../surface';

/** The field a dotted path ends on, named by the whole path. */
export const builderFieldAt = (
  scope: ViewAt,
  path: string,
  opts?: SurfaceOptions,
): BuilderField | undefined => {
  const names = path.split('.');
  const at = viewAt(scope, names.slice(0, -1).join('.'));
  const field = describeScopeFields(at, opts).find(({ name }) => name === last(names));
  return field && { ...field, name: path };
};
