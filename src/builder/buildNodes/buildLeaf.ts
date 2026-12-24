import { type Condition, type ValueShape, validateRuleInLens } from '@inixiative/json-rules';
import { type RulePath, removeNode, setNode } from '../../core/tree';
import { isPreset, matchFacet } from '../../schema/decoration';
import { genericOperators, knownValueShape, operandClass } from '../../schema/surface';
import { buildValueInputControl } from '../buildValueInputControl';
import { labelledOptions } from '../labelledOptions';
import { defaultRule, ruleForField } from '../nodes';
import { type Ctx, operatorLabel, type Rec } from './context';
import { hoistBadge } from './hoistBadge';
import { leafIssues } from './issues';
import { nodeId, valueOptionsOf } from './nodeParts';
import type { LeafNode } from './nodeTypes';
import { pathChoices } from './pathChoices';
import { axisSiblings, pinField } from './pinField';
import { presetVariables } from './presetVariables';
import { enclose, enclosingScopes, locate, type Scope, selectableFields } from './scope';

export const buildLeaf = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): LeafNode => {
  const id = nodeId(node, path);
  // A root leaf has no parent array to splice out of — deleting it clears to a blank group.
  const remove = () => ctx.commit(path.length ? removeNode(ctx.root, path) : { all: [] });
  const setLeafKind = (k: 'field' | 'boolean') =>
    ctx.commit(setNode(ctx.root, path, k === 'boolean' ? true : defaultRule(scope.fields)));

  if (typeof node === 'boolean') {
    return {
      kind: 'leaf',
      id,
      path,
      depth,
      leafKind: 'boolean',
      setLeafKind,
      literal: {
        value: node,
        set: (v) => ctx.commit(setNode(ctx.root, path, v)),
        options: labelledOptions(ctx.controlLabels, 'literal'),
      },
      valid: true,
      remove,
    };
  }

  const rec = node as Rec;
  const fieldName = rec.field as string | undefined;
  // Resolve the base field in the scope its prefix names: an exact match, or a Json
  // column carrying a dotted sub-path. An out-of-bounds prefix resolves nothing.
  const located = fieldName === undefined ? undefined : locate(fieldName, scope);
  const frameFields = located?.frame.fields ?? [];
  const localName = located?.name;
  let field = pinField(
    frameFields.find((f) => f.name === localName),
    axisSiblings(ctx.root, path),
  );
  let baseName = fieldName;
  let subPath: string | undefined;
  if (!field && located && localName?.includes('.')) {
    const head = localName.slice(0, localName.indexOf('.'));
    const candidate = frameFields.find((f) => f.name === head);
    if (candidate?.acceptsSubPath) {
      field = candidate;
      baseName = `${located.prefix}${head}`;
      subPath = localName.slice(head.length + 1);
    }
  }
  // A sub-path leaf lands BELOW the Json column's boundary, on a value the column does
  // not declare: its kind is unknown, so the generic operator set stands (the column's
  // own Json operators — isEmpty/exists — describe the column), and its allowed value
  // set gates the column, never what lives under it. Mirrors the lens checker: nothing
  // below the boundary resolves, and the kernel compares the traversed value untyped.
  const declared = subPath === undefined ? field : undefined;
  const operators =
    subPath === undefined
      ? field?.operators
      : genericOperators(ctx.surfaceOpts.targets, ctx.surfaceOpts.positive && 'strict');
  const operator = (rec.dateOperator ?? rec.operator) as string | undefined;
  const family = rec.dateOperator !== undefined ? 'date' : 'field';
  const operatorOptions = operators
    ? [...new Set([...operators.field, ...operators.date])].map((o) => ({
        value: o,
        label: operatorLabel(o, ctx),
      }))
    : [];
  const shape: ValueShape = (operator ? knownValueShape(operator, family) : undefined) ?? 'none';
  const valueOptions = valueOptionsOf(declared);
  const fieldValid = field !== undefined;
  const valueValid = ((): boolean => {
    const allowed = declared?.enumValues;
    if (!allowed) return true;
    const v = rec.value;
    const vals = Array.isArray(v) ? v : [v];
    return vals.every((x) => x == null || typeof x !== 'string' || allowed.includes(x));
  })();
  const setLeafValue = (value: unknown) =>
    ctx.commit(setNode(ctx.root, path, { ...rec, value } as Condition));
  const valueMode: 'value' | 'path' | 'bind' =
    rec.bind !== undefined ? 'bind' : rec.path !== undefined ? 'path' : 'value';
  const leafMatch = scope.decoration ? matchFacet(scope.at, scope.decoration, node) : undefined;
  const leafHoist = hoistBadge(leafMatch, scope.fields, baseName ?? '', declared);

  const leaf: LeafNode = {
    kind: 'leaf',
    id,
    path,
    depth,
    leafKind: 'field',
    setLeafKind,
    field: {
      value: baseName,
      options: selectableFields(scope.fields).map((f) => ({
        value: f.name,
        label: f.label,
        icon: f.icon,
      })),
      set: (name) => {
        const at = locate(name, scope);
        const next = at?.frame.fields.find((f) => f.name === at.name);
        if (next)
          ctx.commit(
            setNode(
              ctx.root,
              path,
              ruleForField({ ...next, name }, rec.__id as string | undefined),
            ),
          );
      },
      valid: fieldValid,
      acceptsSubPath: field?.acceptsSubPath,
      subPath,
      setSubPath: field?.acceptsSubPath
        ? (sub: string) =>
            ctx.commit(
              setNode(ctx.root, path, {
                ...rec,
                field: sub ? `${baseName}.${sub}` : baseName,
              } as Condition),
            )
        : undefined,
    },
    operator: {
      value: operator,
      options: operatorOptions,
      set: (op) => {
        const isDate = operators?.date.includes(op as never) ?? false;
        // The operand follows the operator's class: a no-operand operator
        // (isEmpty/isNotEmpty) must not inherit one — validateRule rejects any value
        // on it — and a scalar ↔ range ↔ list ↔ window switch must not carry the old
        // one (`between` over a bare string is an invalid rule with no visible
        // cause). A same-class switch keeps it, so `equals → greaterThan` and
        // `equals → contains` leave what the user typed alone. An operator the
        // catalog does not know (a persisted legacy rule) has no class: the switch
        // still commits and the operand is left as it is.
        const next = operandClass(op, isDate ? 'date' : 'field');
        const prev = operator === undefined ? undefined : operandClass(operator, family);
        const dropOperand =
          next === 'none' || (prev !== undefined && next !== undefined && prev !== next);
        const { operator: _o, dateOperator: _d, value: v, path: p, bind: b, ...rest } = rec;
        ctx.commit(
          setNode(ctx.root, path, {
            ...rest,
            ...(dropOperand
              ? {}
              : {
                  ...(v !== undefined ? { value: v } : {}),
                  ...(p !== undefined ? { path: p } : {}),
                  ...(b !== undefined ? { bind: b } : {}),
                }),
            [isDate ? 'dateOperator' : 'operator']: op,
          } as Condition),
        );
      },
    },
    value: {
      current: rec.value,
      shape,
      kind: declared?.kind,
      options: valueOptions,
      valid: valueValid,
      set: setLeafValue,
      ...buildValueInputControl({
        current: rec.value,
        shape,
        kind: declared?.kind,
        options: valueOptions,
        set: setLeafValue,
        labels: ctx.controlLabels,
      }),
      mode: valueMode,
      modeOptions: labelledOptions(ctx.controlLabels, 'valueMode'),
      setMode: (m) => {
        if (m === valueMode) return;
        const { value: _v, path: _p, bind: _b, ...rest } = rec;
        const next =
          m === 'path'
            ? { ...rest, path: (rec.path as string) ?? '' }
            : m === 'bind'
              ? { ...rest, bind: (rec.bind as string) ?? '' }
              : { ...rest, value: rec.value ?? '' };
        ctx.commit(setNode(ctx.root, path, next as Condition));
      },
      path:
        valueMode === 'path'
          ? {
              set: (p) => {
                const { value: _v, bind: _b, ...rest } = rec;
                ctx.commit(setNode(ctx.root, path, { ...rest, path: p } as Condition));
              },
              ...pathChoices(
                scope,
                ctx,
                rec,
                declared && located
                  ? { frame: located.frame, name: declared.name, kind: declared.kind }
                  : undefined,
              ),
            }
          : undefined,
      bind:
        valueMode === 'bind'
          ? {
              value: rec.bind as string | undefined,
              set: (name) => {
                const { value: _v, path: _p, ...rest } = rec;
                ctx.commit(setNode(ctx.root, path, { ...rest, bind: name } as Condition));
              },
            }
          : undefined,
    },
    hoist: leafHoist,
    atomic: leafMatch && isPreset(leafMatch) ? true : undefined,
    scopes: enclosingScopes(scope, ctx),
    // The gate, and the value set the visit offers (a sourced field's fetched options, cut
    // to its partition) — the gate knows no fetched set.
    valid:
      valueValid &&
      validateRuleInLens(enclose(scope, node), ctx.view.lens).ok &&
      leafIssues(scope, node, path, ctx).length === 0,
    remove,
  };
  return leaf.atomic && leafMatch ? { ...leaf, variables: presetVariables(leafMatch, leaf) } : leaf;
};
