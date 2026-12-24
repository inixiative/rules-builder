import { type Condition, validateRuleInLens } from '@inixiative/json-rules';
import { type RulePath, removeNode, setNode } from '../../core/tree';
import { buildNode } from './buildNode';
import { asRoot } from './buildRoot';
import type { Ctx, Rec } from './context';
import { targetIssues } from './issues';
import { clearSyntheticEmpty } from './nodeParts';
import type { IfNode } from './nodeTypes';
import { enclose, type Scope } from './scope';

export const buildIf = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): IfNode => {
  const rec = node as Rec;
  const slot = (key: 'if' | 'then' | 'else') => {
    const raw = rec[key] as Condition | undefined;
    const normalized = asRoot(raw ?? undefined);
    const slotCtx =
      normalized === raw
        ? ctx
        : { ...ctx, root: setNode(ctx.root, path, { ...rec, [key]: normalized } as Condition) };
    return clearSyntheticEmpty(
      raw,
      buildNode(normalized, [...path, key], depth + 1, slotCtx, scope),
    );
  };
  return {
    kind: 'if',
    id: path.length ? path.join('.') : 'root',
    path,
    depth,
    if: slot('if'),
    then: slot('then'),
    else: rec.else !== undefined ? slot('else') : undefined,
    addElse:
      rec.else === undefined
        ? () =>
            ctx.commit(setNode(ctx.root, path, { ...rec, else: { all: [] } } as Rec as Condition))
        : undefined,
    removeElse:
      rec.else !== undefined
        ? () => {
            const { else: _drop, ...rest } = rec;
            ctx.commit(setNode(ctx.root, path, rest as Condition));
          }
        : undefined,
    valid:
      validateRuleInLens(enclose(scope, node), ctx.view.lens).ok &&
      targetIssues(scope, node, ctx).length === 0,
    remove: () => ctx.commit(path.length ? removeNode(ctx.root, path) : { all: [] }),
  };
};
