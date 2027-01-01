import {
  type Condition,
  describeValue,
  type FieldKind,
  inferValueType,
  listItems,
  type ValidationIssue,
  type ValueExpression,
  type ValueType,
  valueExpressionShape,
} from '@inixiative/json-rules';
import { toMerged } from 'es-toolkit';
import { type BuilderNode, buildRoot, type PickOption } from '../builder/buildNodes';
import { withNamedOption } from '../builder/withNamedOption';
import { isPathAtOrUnder } from '../core/tree';
import { CONTROL_LABELS, type ControlLabels } from '../schema/controlLabels';
import {
  type BuilderField,
  describeRowFields,
  type LensView,
  type SurfaceOptions,
  viewRoot,
} from '../schema/surface';
import {
  type AggregateListControl,
  type AggregateValueFields,
  buildAggregateFields,
} from './buildAggregateValue';
import {
  buildLiteralFields,
  type LiteralKind,
  type LiteralKindControl,
  type LiteralValueFields,
} from './buildLiteralValue';
import { issuePathOf, setValueAt, type ValuePath } from './valueTree';

type Rec = Record<string, unknown>;

/** The shapes a value editor offers: a literal (including dates), a field path, a runtime
 *  binding, an aggregate, if / then / else, or a list. */
export type ValueEditorShape = 'literal' | 'field' | 'bind' | 'aggregate' | 'if' | 'list';

export const VALUE_SHAPES: readonly ValueEditorShape[] = [
  'literal',
  'field',
  'bind',
  'aggregate',
  'if',
  'list',
];

export type ValueBuilderOptions = {
  /** The view the value reads: its paths, relations and the conditions an `if` authors. */
  view: LensView;
  /** The anchor's fields, for the conditions an `if` or an aggregate authors. */
  fields: BuilderField[];
  maxDepth?: number;
  commit: (next: ValueExpression) => void;
  /** Offer `{ bind }` sources (`false` for an app that refuses binds). Default true. */
  bindings?: boolean;
  /** The shapes offered (default {@link VALUE_SHAPES}). */
  shapes?: readonly ValueEditorShape[];
  /** The kind the caller's target holds (a map column's). A literal is stamped
   *  `{ value, coerceType }` when this is DateTime or numeric (json-rules FEAT-008), so it reads
   *  as that kind; json-rules never guesses it. */
  expectedKind?: FieldKind;
  /** Whether the target accepts a value of this type (the caller's column check). */
  acceptsType?: (type: ValueType) => boolean;
  surfaceOpts?: SurfaceOptions;
};

/** The shape control every value node carries. */
export type ValueShapeControl = {
  value: ValueEditorShape;
  options: PickOption<ValueEditorShape>[];
  set: (shape: ValueEditorShape) => void;
};

type ValueNodeBase = {
  id: string;
  path: ValuePath;
  depth: number;
  shape: ValueShapeControl;
  /** The type json-rules infers here; null when it can't (an unknown path, a binding). */
  type: ValueType | null;
  /** json-rules' issues at this node (shape, lens gate, type), not its children's. */
  issues: ValidationIssue[];
  /** The caller's `acceptsType`, at the root only. */
  accepted?: boolean;
  /** True when this node has no issues of its own and is not rejected by `acceptsType`. */
  valid: boolean;
  remove?: () => void;
};

export type LiteralValueNode = ValueNodeBase & { kind: 'literal' } & LiteralValueFields;

export type FieldValueNode = ValueNodeBase & {
  kind: 'field';
  /** The path read, from the row's values the lens shows: through to-one relations, never past
   *  a list. */
  sourcePath: { value?: string; options: PickOption[]; set: (path: string) => void };
};

export type BindValueNode = ValueNodeBase & {
  kind: 'bind';
  /** The binding read at execution time. */
  bindName: { value?: string; set: (name: string) => void };
};

export type AggregateValueNode = ValueNodeBase & {
  kind: 'aggregate';
  list: AggregateListControl;
  mode: AggregateValueFields['mode'];
  field?: AggregateValueFields['field'];
};

export type IfValueNode = ValueNodeBase & {
  kind: 'if';
  if: BuilderNode;
  then: ValueNode;
  else?: ValueNode;
  addElse?: () => void;
  removeElse?: () => void;
};

export type ListValueNode = ValueNodeBase & {
  kind: 'list';
  items: ValueNode[];
  addItem: () => void;
  distinct: { value: boolean; set: (distinct: boolean) => void };
};

export type ValueNode =
  | LiteralValueNode
  | FieldValueNode
  | BindValueNode
  | AggregateValueNode
  | IfValueNode
  | ListValueNode;

export type { AggregateListControl, LiteralKind, LiteralKindControl };

type Ctx = Required<Omit<ValueBuilderOptions, 'expectedKind' | 'acceptsType'>> & {
  root: ValueExpression;
  expectedKind?: FieldKind;
  acceptsType?: (type: ValueType) => boolean;
  controlLabels: ControlLabels;
  /** json-rules' issues at a value position (`$`, `$.then`, `$[1]`). */
  issues: ValidationIssue[];
  /** Its lens-gate issues, which name the row path read (`owner.nope`), claimed by the node that
   *  reads that path. */
  gateIssues: ValidationIssue[];
  claimed: Set<ValidationIssue>;
};

const defaultForShape = (shape: ValueEditorShape): ValueExpression => {
  switch (shape) {
    case 'literal':
      return '';
    case 'field':
      return { path: '' } as ValueExpression;
    case 'bind':
      return { bind: '' } as ValueExpression;
    case 'aggregate':
      return { field: '', aggregate: { mode: 'count' } } as ValueExpression;
    case 'if':
      return { if: { all: [] }, then: '' } as ValueExpression;
    case 'list':
      return [];
  }
};

const editorShapeOf = (expr: ValueExpression): { shape: ValueEditorShape; unreadable: boolean } => {
  const raw = valueExpressionShape(expr);
  if (raw === null) return { shape: 'literal', unreadable: true };
  if (raw === 'literal' || raw === 'date') return { shape: 'literal', unreadable: false };
  if (raw === 'source') {
    const rec = expr as Rec;
    if ('value' in rec) return { shape: 'literal', unreadable: false };
    return { shape: typeof rec.bind === 'string' ? 'bind' : 'field', unreadable: false };
  }
  return { shape: raw, unreadable: false };
};

const typeOf = (expr: unknown, view: LensView): ValueType | null => {
  try {
    return inferValueType(expr as ValueExpression, view.lens);
  } catch {
    return null;
  }
};

// The lens-gate issues for the row paths a node reads: a path, a relation and everything below it.
const gateIssuesFor = (ctx: Ctx, reads: (string | undefined)[]): ValidationIssue[] => {
  const mine = ctx.gateIssues.filter((issue) =>
    reads.some((read) => read && isPathAtOrUnder(issue.path, read)),
  );
  for (const issue of mine) ctx.claimed.add(issue);
  return mine;
};

// The issues at `at` and below, minus those a child node owns.
const issuesAt = (ctx: Ctx, at: string, childPaths: string[]): ValidationIssue[] =>
  ctx.issues.filter(
    (issue) =>
      isPathAtOrUnder(issue.path, at) &&
      !childPaths.some((child) => isPathAtOrUnder(issue.path, child)),
  );

const shapeOptionsFor = (
  shape: ValueEditorShape,
  depth: number,
  inList: boolean,
  ctx: Ctx,
): PickOption<ValueEditorShape>[] => {
  const offered = ctx.shapes
    .filter((s) => {
      if (s === 'bind' && !ctx.bindings) return false;
      if (s === 'list' && inList) return false;
      if (depth >= ctx.maxDepth && s !== 'literal' && s !== 'field' && s !== 'bind') return false;
      return true;
    })
    .map(
      (s): PickOption<ValueEditorShape> => ({ value: s, label: ctx.controlLabels.valueShape[s] }),
    );
  return withNamedOption(offered, shape, offered, ctx.controlLabels.valueShape[shape]);
};

const build = (
  expr: ValueExpression,
  path: ValuePath,
  depth: number,
  inList: boolean,
  ctx: Ctx,
): ValueNode => {
  const { shape, unreadable } = editorShapeOf(expr);
  const at = issuePathOf(path);
  const write = (next: ValueExpression | undefined) => ctx.commit(setValueAt(ctx.root, path, next));
  const nodeType = typeOf(expr, ctx.view);
  const shapeControl: ValueShapeControl = {
    value: shape,
    options: shapeOptionsFor(shape, depth, inList, ctx),
    set: (next) => write(defaultForShape(next)),
  };
  const makeBase = (childPaths: string[], extraIssues: ValidationIssue[] = []): ValueNodeBase => {
    const issues = [...issuesAt(ctx, at, childPaths), ...extraIssues];
    return {
      id: path.length ? path.join('.') : 'root',
      path,
      depth,
      shape: shapeControl,
      type: nodeType,
      issues,
      valid: issues.length === 0,
    };
  };

  if (shape === 'literal') {
    const base = makeBase([]);
    return {
      ...base,
      kind: 'literal',
      ...buildLiteralFields({
        expr,
        unreadable,
        expectedKind: ctx.expectedKind,
        controlLabels: ctx.controlLabels,
        write: (next) => write(next),
      }),
    };
  }

  if (shape === 'field') {
    const rec = expr as Rec;
    const currentPath = rec.path as string | undefined;
    const row = describeRowFields(viewRoot(ctx.view), ctx.surfaceOpts);
    const base = makeBase([], gateIssuesFor(ctx, [currentPath]));
    return {
      ...base,
      kind: 'field',
      sourcePath: {
        value: currentPath,
        options: withNamedOption(
          row
            .filter(({ field }) => !field.relation)
            .map(({ path: p, field }) => ({ value: p, label: field.label })),
          currentPath,
        ),
        set: (p) => write({ ...rec, path: p } as ValueExpression),
      },
    };
  }

  if (shape === 'bind') {
    const rec = expr as Rec;
    const rawIssues = issuesAt(ctx, at, []);
    const issues = ctx.bindings
      ? rawIssues.filter((issue) => issue.code !== 'untyped_binding')
      : rawIssues;
    return {
      id: path.length ? path.join('.') : 'root',
      path,
      depth,
      shape: shapeControl,
      type: nodeType,
      issues,
      valid: issues.length === 0,
      kind: 'bind',
      bindName: {
        value: rec.bind as string | undefined,
        set: (b) => write({ ...rec, bind: b } as ValueExpression),
      },
    };
  }

  if (shape === 'aggregate') {
    const rec = expr as Rec;
    const { list, mode, field, readPaths } = buildAggregateFields({
      rec,
      view: ctx.view,
      fields: ctx.fields,
      maxDepth: ctx.maxDepth,
      surfaceOpts: ctx.surfaceOpts,
      controlLabels: ctx.controlLabels,
      write: (next) => write(next),
    });
    const base = makeBase([], gateIssuesFor(ctx, readPaths));
    return { ...base, kind: 'aggregate', list, mode, field };
  }

  if (shape === 'if') {
    const rec = expr as Rec;
    const thenPath: ValuePath = [...path, 'then'];
    const elsePath: ValuePath = [...path, 'else'];
    const base = makeBase([`${at}.if`, issuePathOf(thenPath), issuePathOf(elsePath)]);
    return {
      ...base,
      kind: 'if',
      if: buildRoot(
        rec.if as Condition | undefined,
        ctx.view,
        ctx.fields,
        ctx.maxDepth,
        (next) => write({ ...rec, if: next } as ValueExpression),
        { surfaceOpts: ctx.surfaceOpts },
      ),
      then: build(rec.then as ValueExpression, thenPath, depth + 1, inList, ctx),
      else:
        rec.else !== undefined
          ? build(rec.else as ValueExpression, elsePath, depth + 1, inList, ctx)
          : undefined,
      addElse:
        rec.else === undefined ? () => write({ ...rec, else: '' } as ValueExpression) : undefined,
      removeElse:
        rec.else !== undefined
          ? () => ctx.commit(setValueAt(ctx.root, elsePath, undefined))
          : undefined,
    };
  }

  // list
  const items = listItems(expr) as ValueExpression[];
  const distinct = !Array.isArray(expr) && (expr as Rec).distinct === true;
  const itemPaths = items.map((_, i) => [...path, i] as ValuePath);
  const base = makeBase(itemPaths.map((p) => issuePathOf(p)));
  return {
    ...base,
    kind: 'list',
    items: items.map((item, i) => ({
      ...build(item, itemPaths[i], depth + 1, true, ctx),
      remove: () => ctx.commit(setValueAt(ctx.root, itemPaths[i], undefined)),
    })),
    addItem: () =>
      write(
        (distinct ? { list: [...items, ''], distinct: true } : [...items, '']) as ValueExpression,
      ),
    distinct: {
      value: distinct,
      set: (next) => write((next ? { list: items, distinct: true } : items) as ValueExpression),
    },
  };
};

/**
 * The headless descriptor tree of a value expression (json-rules `evaluateValue`'s grammar): one
 * node per value, each with its shape picker, its inferred type and json-rules' issues at it.
 * An `if`'s condition and an aggregate's element condition, filter and ordering are the
 * condition builder's own nodes. Pure: every action computes the next expression and calls
 * `commit`.
 */
export const buildValueExpressionRoot = (
  expression: ValueExpression | undefined,
  opts: ValueBuilderOptions,
): ValueNode => {
  const root = expression === undefined ? defaultForShape('literal') : expression;
  const surfaceOpts = opts.surfaceOpts ?? {};
  const ctx: Ctx = {
    root,
    view: opts.view,
    fields: opts.fields,
    maxDepth: opts.maxDepth ?? 4,
    commit: opts.commit,
    bindings: opts.bindings ?? true,
    shapes: opts.shapes ?? VALUE_SHAPES,
    expectedKind: opts.expectedKind,
    acceptsType: opts.acceptsType,
    surfaceOpts,
    controlLabels: toMerged(CONTROL_LABELS, surfaceOpts.controlLabels ?? {}),
    issues: [],
    gateIssues: [],
    claimed: new Set(),
  };
  for (const issue of describeValue(root, opts.view.lens).errors)
    (issue.path.startsWith('$') ? ctx.issues : ctx.gateIssues).push(issue);
  const built = build(root, [], 0, false, ctx);
  // A gate issue no node reads stays on the whole value.
  const unclaimed = ctx.gateIssues.filter((issue) => !ctx.claimed.has(issue));
  const issues = unclaimed.length ? [...built.issues, ...unclaimed] : built.issues;
  const accepted = ctx.acceptsType && built.type ? ctx.acceptsType(built.type) : undefined;
  return {
    ...built,
    issues,
    ...(accepted !== undefined ? { accepted } : {}),
    valid: issues.length === 0 && accepted !== false,
  };
};
