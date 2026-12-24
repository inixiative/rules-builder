import {
  type BuilderField,
  describeScopeFields,
  type SurfaceOptions,
  type ViewAt,
} from '../surface';
import { hopsOf } from './facetPath';

/** The field a dotted path ends on, named by the whole path. */
export const columnAt = (
  scope: ViewAt,
  path: string,
  opts?: SurfaceOptions,
): BuilderField | undefined => {
  const hop = hopsOf(scope, path)[path.split('.').length - 1];
  const column = hop && describeScopeFields(hop.at, opts).find(({ name }) => name === hop.name);
  return column && { ...column, name: path };
};
