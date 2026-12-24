import type { BuilderField } from './builderField';
import { makeFieldDescriber } from './makeFieldDescriber';
import type { SurfaceOptions } from './surfaceOptions';
import { type ViewAt, visitOf } from './view';

/** The selectable fields at one scope of a view — exactly what the lens shows on that path.
 *  Field, relation, icon, and value decor resolve through {@link DecorationLabels}:
 *  `paths[anchorPath]` → longest model-rooted suffix in `models` → target model in `models`. */
export const describeScopeFields = (scope: ViewAt, opts: SurfaceOptions = {}): BuilderField[] => {
  const visit = visitOf(scope);
  if (!visit) return [];
  const describeField = makeFieldDescriber(scope, visit, opts);
  return Object.entries(visit.fields).map(([name, entry]) => describeField(name, entry));
};
