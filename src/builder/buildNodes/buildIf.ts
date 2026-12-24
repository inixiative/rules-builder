import type { Condition } from '@inixiative/json-rules';
import { omit } from 'es-toolkit';
import { setNode } from '../../core/tree';
import { buildNode } from './buildNode';
import { asRoot } from './buildRoot';
import type { Ctx, Rec } from './context';
import { clearSyntheticEmpty } from './emptyGroup';
import { isRuleValid } from './issues';
import { nodeId } from './nodeId';
import { type NodeSite, replaceNode } from './nodeSite';
import type { BuilderNode, IfNode } from './nodeTypes';
import { makeRemove } from './removeControl';

/** The slot's condition as a node of its own; one the rule leaves out is built as a blank group. */
const buildSlot = (site: NodeSite, key: 'if' | 'then' | 'else'): BuilderNode => {
  const { path, depth, ctx } = site;
  const rec = site.node as Rec;
  const authored = rec[key] as Condition | undefined;
  const node = asRoot(authored ?? undefined);
  const slotCtx: Ctx =
    node === authored
      ? ctx
      : { ...ctx, root: setNode(ctx.root, path, { ...rec, [key]: node } as Rec as Condition) };
  return clearSyntheticEmpty(
    authored,
    buildNode({ ...site, node, path: [...path, key], depth: depth + 1, ctx: slotCtx }),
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
    addElse: hasElse ? undefined : () => replaceNode(site, { ...rec, else: { all: [] } }),
    removeElse: hasElse ? () => replaceNode(site, omit(rec, ['else'])) : undefined,
    valid: isRuleValid(site),
    remove: makeRemove(site),
  };
};
