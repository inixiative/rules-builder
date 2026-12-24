import { lastHopAt } from './lastHopAt';
import { type ViewAt, viewAt } from './view';

export type ListElements = {
  relation: { mapName: string; modelName: string };
  /** The visit the lens shows them on. */
  elementsAt: ViewAt;
};

/** The elements of the list of related rows a path ends on. */
export const listElementsAt = (scope: ViewAt, path: string): ListElements | undefined => {
  const list = lastHopAt(scope, path);
  if (!list?.relation || !list.entry.isList) return undefined;
  return { relation: list.relation, elementsAt: viewAt(list.scope, list.field) };
};
