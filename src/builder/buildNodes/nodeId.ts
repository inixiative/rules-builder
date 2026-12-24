import type { Rec } from './context';
import type { NodeSite } from './nodeSite';

export const nodeId = ({ node, path }: NodeSite): string => {
  const rec = node as Rec;
  return (rec.__groupId as string) ?? (rec.__id as string) ?? String(path[path.length - 1] ?? 0);
};
