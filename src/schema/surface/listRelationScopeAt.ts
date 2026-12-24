import { relationTargetOf } from '@inixiative/json-rules';
import { type ViewAt, viewAt, visitOf } from './view';

/** The target model and scope of a (possibly dotted) list relation the lens shows from `scope`. */
export const listRelationScopeAt = (
  scope: ViewAt,
  path: string | undefined,
): { target: { mapName: string; modelName: string }; at: ViewAt } | undefined => {
  if (!path) return undefined;
  const segments = path.split('.');
  let at = scope;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const visit = visitOf(at);
    if (!visit || !Object.hasOwn(visit.fields, seg)) return undefined;
    const entry = visit.fields[seg];
    const target = relationTargetOf(entry, visit.mapName);
    if (!target) return undefined;
    at = viewAt(at, seg);
    if (i === segments.length - 1) return entry.isList ? { target, at } : undefined;
  }
  return undefined;
};
