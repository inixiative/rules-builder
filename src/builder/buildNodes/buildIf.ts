import type { Condition } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { setNode } from '../../core/tree';
import { buildNode } from './buildNode';
import type { Rec } from './context';
import { isRuleValid } from './issues';
import { makeRemove } from './makeRemove';
import { nodeId } from './nodeId';
import { commitNode, type NodeSite } from './nodeSite';
import type { BuilderNode, IfNode } from './nodeTypes';
import { warnOnlyWhenAuthored } from './warnOnlyWhenAuthored';

/** The slot's condition as a node of its own; one the rule leaves out is built as a blank group. */
const buildSlot = (site: NodeSite, key: 'if' | 'then' | 'else'): BuilderNode => {
  const { path, depth, ctx } = site;
  const rec = site.node as Rec;
  const node = (rec[key] ?? { all: [] }) as Condition;
  const root = setNode(ctx.root, path, { ...rec, [key]: node } as Condition);
  return warnOnlyWhenAuthored(
    rec[key],
    buildNode({ ...site, node, path: [...path, key], depth: depth + 1, ctx: { ...ctx, root } }),
  );
};

export const buildIf = (site: NodeSite): IfNode => {
  const { path, depth } = site;
  const rec = site.node as Rec;
  const hasElse = rec.else !== undefined;
  return {
    kind: 'if',
    id: nodeId(site),
    path,
    depth,
    if: buildSlot(site, 'if'),
    then: buildSlot(site, 'then'),
    else: hasElse ? buildSlot(site, 'else') : undefined,
    addElse: hasElse ? undefined : () => commitNode(site, { ...rec, else: { all: [] } }),
    removeElse: hasElse ? () => commitNode(site, omit(rec, ['else'])) : undefined,
    valid: isRuleValid(site),
    remove: makeRemove(site),
  };
};
