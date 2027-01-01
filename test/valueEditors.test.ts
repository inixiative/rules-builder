import { beforeEach, describe, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/field-map';
import { type Categorization, Operator, type ValueExpression } from '@inixiative/json-rules';
import { AGGREGATE_MODE_LABELS } from '../src/schema/aggregateModeLabels';
import { CONTROL_LABELS } from '../src/schema/controlLabels';
import {
  describeScopeFields,
  resolve,
  type SurfaceOptions,
  viewRoot,
  withAllRelations,
} from '../src/schema/surface';
import {
  type AggregateValueNode,
  type BindValueNode,
  buildCategorizationRoot,
  buildValueExpressionRoot,
  cleanCategorization,
  cleanValue,
  type FieldValueNode,
  type IfValueNode,
  type ListValueNode,
  type LiteralValueNode,
} from '../src/values';

const map: FieldMap = {
  models: {
    Account: {
      fields: {
        tier: { kind: 'scalar', type: 'String' },
        seats: { kind: 'scalar', type: 'Int' },
        renewedAt: { kind: 'scalar', type: 'DateTime' },
        scores: { kind: 'scalar', type: 'Int', isList: true },
        tags: { kind: 'scalar', type: 'String', isList: true },
        owner: { kind: 'object', type: 'User' },
        deals: { kind: 'object', type: 'Deal', isList: true },
        members: { kind: 'object', type: 'User', isList: true },
      },
    },
    User: { fields: { email: { kind: 'scalar', type: 'String' } } },
    Deal: {
      fields: {
        amount: { kind: 'scalar', type: 'Float' },
        stage: { kind: 'scalar', type: 'String' },
      },
    },
  },
};

const view = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'Account' }));
const fields = describeScopeFields(viewRoot(view));

let committed: ValueExpression | undefined;
const value = (
  expr: ValueExpression,
  extra: Record<string, unknown> = {},
  surfaceOpts?: SurfaceOptions,
) =>
  buildValueExpressionRoot(expr, {
    view,
    fields,
    commit: (next) => {
      committed = next;
    },
    ...(surfaceOpts ? { surfaceOpts } : {}),
    ...extra,
  });

beforeEach(() => {
  committed = undefined;
});

describe('a literal', () => {
  test('exposes literalKind and shared ValueInputControl for text, number, boolean, date, and null', () => {
    const str = value('gold') as LiteralValueNode;
    expect(str.kind).toBe('literal');
    expect(str.valid).toBe(true);
    expect(str.literalKind?.value).toBe('string');
    expect(str.literalKind?.options.map((o) => o.label)).toEqual([
      CONTROL_LABELS.literalKind.string,
      CONTROL_LABELS.literalKind.number,
      CONTROL_LABELS.literalKind.boolean,
      CONTROL_LABELS.literalKind.date,
      CONTROL_LABELS.literalKind.null,
    ]);
    expect(str.input?.input).toBe('text');
    expect(str.input?.text).toBe('gold');
    str.input?.set(str.input.parseText('silver'));
    expect(committed).toBe('silver');

    str.literalKind?.set('number');
    expect(committed).toBe(0);
    const num = value(42) as LiteralValueNode;
    expect(num.literalKind?.value).toBe('number');
    expect(num.input?.input).toBe('number');
    expect(num.input?.text).toBe('42');
    num.input?.set(num.input.parseText('99'));
    expect(committed).toBe(99);
    // Clearing a numeric draft does not commit undefined or flip the literal kind.
    committed = undefined;
    num.input?.set(num.input.parseText(''));
    expect(committed).toBeUndefined();

    const bool = value(true) as LiteralValueNode;
    expect(bool.literalKind?.value).toBe('boolean');
    expect(bool.input?.input).toBe('boolean');
    expect(bool.input?.booleanOptions?.map((o) => o.label)).toEqual(['true', 'false']);
    bool.input?.set(bool.input.parseText('false'));
    expect(committed).toBe(false);

    const nil = value(null) as LiteralValueNode;
    expect(nil.literalKind?.value).toBe('null');
    expect(nil.input).toBeUndefined();
    expect(nil.raw).toBeNull();
  });

  test('stamps expectedKind, hides literalKind under expectedKind, and clears to blank rather than empty coerceType', () => {
    const node = value('', { expectedKind: 'DateTime' }) as LiteralValueNode;
    expect(node.coerceType).toBe('DateTime');
    expect(node.literalKind).toBeUndefined();
    expect(node.input?.input).toBe('dateValue');
    node.input?.set('2027-01-01');
    expect(committed).toEqual({ value: '2027-01-01', coerceType: 'DateTime' });

    // Clearing writes blank, never `{ value: '', coerceType: 'DateTime' }`.
    node.input?.set(undefined);
    expect(committed).toBe('');

    // Switching to relative writes a bare DateExpr (never wrapped in `{ value }`).
    node.input?.dateForm?.set('relative');
    expect(committed).toEqual({ ago: { days: 30 } });

    // Numeric expectedKind stamps consistently for both numbers and strings.
    const num = value('', { expectedKind: 'Int' }) as LiteralValueNode;
    expect(num.input?.input).toBe('number');
    num.input?.set(12);
    expect(committed).toEqual({ value: '12', coerceType: 'Int' });
    num.input?.set('12');
    expect(committed).toEqual({ value: '12', coerceType: 'Int' });
    num.input?.set(undefined);
    expect(committed).toBe('');
  });

  test('preserves loaded coerceType when editing without expectedKind and keeps display/write aligned under expectedKind', () => {
    const coerced = value({
      value: '2027-01-01',
      coerceType: 'DateTime',
    } as ValueExpression) as LiteralValueNode;
    expect(coerced.kind).toBe('literal');
    expect(coerced.coerceType).toBe('DateTime');
    expect(coerced.literalKind?.value).toBe('date');
    expect(coerced.input?.input).toBe('dateValue');
    expect(coerced.input?.text).toBe('2027-01-01');
    coerced.input?.set('2027-02-01');
    expect(committed).toEqual({ value: '2027-02-01', coerceType: 'DateTime' });
    expect(coerced.type?.kind).toBe('DateTime');

    // Clearing an unstamped coerced literal keeps the date picker open via a transient coerced
    // blank (which cleanValue strips) instead of flipping to a plain text input.
    coerced.input?.set(coerced.input.parseText(''));
    expect(committed).toEqual({ value: '', coerceType: 'DateTime' });
    expect((value(committed as ValueExpression) as LiteralValueNode).input?.input).toBe(
      'dateValue',
    );
    expect(cleanValue(committed as ValueExpression, view.lens)).toBe('');

    // Mismatched loaded coerceType under expectedKind uses expectedKind for both display and write.
    const overridden = value({ value: '2027-01-01', coerceType: 'Int' } as ValueExpression, {
      expectedKind: 'DateTime',
    }) as LiteralValueNode;
    expect(overridden.coerceType).toBe('DateTime');
    overridden.input?.set('2027-03-01');
    expect(committed).toEqual({ value: '2027-03-01', coerceType: 'DateTime' });

    // Non-conforming literal under expectedKind stays recoverable via the stamped input and
    // marks the node invalid while preserving raw; null on a coerced target is valid and editable.
    const badBool = value(true, { expectedKind: 'DateTime' }) as LiteralValueNode;
    expect(badBool.raw).toBe(true);
    expect(badBool.valid).toBe(false);
    expect(badBool.input?.input).toBe('dateValue');
    expect(badBool.input?.valid).toBe(false);
    badBool.input?.set('2027-04-01');
    expect(committed).toEqual({ value: '2027-04-01', coerceType: 'DateTime' });

    const nullOnInt = value(null, { expectedKind: 'Int' }) as LiteralValueNode;
    expect(nullOnInt.raw).toBeNull();
    expect(nullOnInt.valid).toBe(true);
    expect(nullOnInt.input?.input).toBe('number');
    nullOnInt.input?.set(15);
    expect(committed).toEqual({ value: '15', coerceType: 'Int' });
  });

  test('edits a relative DateExpr natively via dateWindow and keeps shape as literal', () => {
    const node = value({ this: 'month' } as ValueExpression) as LiteralValueNode;
    expect(node.kind).toBe('literal');
    expect(node.shape.value).toBe('literal');
    expect(node.literalKind?.value).toBe('date');
    expect(node.input?.input).toBe('dateValue');
    expect(node.input?.dateForm?.value).toBe('relative');
    expect(node.input?.dateWindow?.reference?.value).toBe('this');
    expect(node.type).toEqual({ kind: 'DateTime', isList: false, nullable: false });

    node.input?.dateWindow?.unit?.set('year');
    expect(committed).toEqual({ this: 'year' });

    // Switching unstamped relative date to fixed emits a transient blank coerced date that cleanValue strips.
    node.input?.dateForm?.set('fixed');
    expect(committed).toEqual({ value: '', coerceType: 'DateTime' });
    expect(cleanValue(committed as ValueExpression, view.lens)).toBe('');
  });

  test('preserves opaque object literals and unreadable nodes read-only via raw without input', () => {
    const obj = value({ value: { a: 1 } } as ValueExpression) as LiteralValueNode;
    expect(obj.kind).toBe('literal');
    expect(obj.literalKind).toBeUndefined();
    expect(obj.input).toBeUndefined();
    expect(obj.raw).toEqual({ a: 1 });

    const unreadable = value({
      field: 'deals',
      aggregate: { mode: 'count' },
      operator: 'greaterThan',
      value: 0,
    } as unknown as ValueExpression) as LiteralValueNode;
    expect(unreadable.kind).toBe('literal');
    expect(unreadable.input).toBeUndefined();
    expect(unreadable.valid).toBe(false);
  });
});

describe('field and bind nodes (flattened shape dropdown)', () => {
  test('offers the row values through to-one relations, never past a list, and preserves sibling keys', () => {
    const node = value({
      path: '',
      offset: { days: 1 },
    } as unknown as ValueExpression) as FieldValueNode;
    expect(node.kind).toBe('field');
    expect(node.shape.value).toBe('field');
    const paths = node.sourcePath.options.map((o) => o.value);
    expect(paths).toContain('owner.email');
    expect(paths).not.toContain('deals.amount');
    node.sourcePath.set('owner.email');
    expect(committed).toEqual({
      path: 'owner.email',
      offset: { days: 1 },
    } as unknown as ValueExpression);
    expect(value({ path: 'seats' } as ValueExpression).type?.kind).toBe('Int');
  });

  test("a path the lens doesn't show is an issue on the node that reads it", () => {
    const node = value({
      if: { all: [] },
      then: { path: 'owner.nope' },
    } as ValueExpression) as IfValueNode;
    expect(node.then.issues.map((i) => i.code)).toContain('not_in_lens');
    expect(node.then.valid).toBe(false);
    expect(node.issues.map((i) => i.code)).not.toContain('not_in_lens');
  });

  test('validates { bind } without untyped_binding when bindings are on, and keeps loaded { bind } switchable when off', () => {
    const bind = value({
      bind: 'actorEmail',
      bindOptional: true,
    } as unknown as ValueExpression) as BindValueNode;
    expect(bind.kind).toBe('bind');
    expect(bind.shape.value).toBe('bind');
    expect(bind.issues).toEqual([]);
    expect(bind.valid).toBe(true);
    expect(bind.type).toBeNull();
    bind.bindName.set('orgName');
    expect(committed).toEqual({
      bind: 'orgName',
      bindOptional: true,
    } as unknown as ValueExpression);

    const noBindsField = value({ path: '' } as ValueExpression, {
      bindings: false,
    }) as FieldValueNode;
    expect(noBindsField.shape.options.map((o) => o.value)).not.toContain('bind');

    const loadedBind = value({ bind: 'actor' } as ValueExpression, {
      bindings: false,
    }) as BindValueNode;
    expect(loadedBind.kind).toBe('bind');
    expect(loadedBind.bindName.value).toBe('actor');
    expect(loadedBind.shape.options.find((o) => o.value === 'bind')?.label).toBe(
      CONTROL_LABELS.valueShape.bind,
    );
    loadedBind.shape.set('field');
    expect(committed).toEqual({ path: '' });
  });
});

describe('an aggregate', () => {
  const sum = { field: 'deals', aggregate: { mode: 'sum', field: 'amount' } } as ValueExpression;

  test('offers only list fields, labels modes via AGGREGATE_MODE_LABELS, and puts all rows first in field options', () => {
    const node = value(sum) as AggregateValueNode;
    expect(node.valid).toBe(true);
    const listValues = node.list.field.options.map((o) => o.value);
    expect(listValues).toContain('deals');
    expect(listValues).toContain('members');
    expect(listValues).toContain('scores');
    expect(listValues).not.toContain('tier');
    expect(listValues).not.toContain('seats');
    expect(listValues).not.toContain('renewedAt');

    expect(node.mode.options).toEqual(
      (['sum', 'avg', 'count', 'min', 'max', 'distinct', 'pick'] as const).map((m) => ({
        value: m,
        label: AGGREGATE_MODE_LABELS[m],
      })),
    );
    expect(node.field?.value).toBe('amount');
    expect(node.field?.options[0]).toEqual({
      value: '',
      label: CONTROL_LABELS.aggregateColumn.rows,
    });
    expect(
      node.field?.options
        .slice(1)
        .map((o) => o.value)
        .sort(),
    ).toEqual(['amount', 'stage']);
    expect(node.type?.kind).toBe('Float');
    expect(node.list.condition).toBeDefined();

    // Selecting '' (all rows) clears aggregate.field and resets mode to count.
    node.field?.set('');
    expect(committed).toEqual({ field: 'deals', aggregate: { mode: 'count' } });
  });

  test('switching list relations drops old column and condition, and switching to a scalar list never leaks arrayOperator', () => {
    const node = value({
      field: 'deals',
      aggregate: { mode: 'sum', field: 'amount' },
      condition: { all: [{ field: 'stage', operator: 'equals', value: 'won' }] },
    } as ValueExpression) as AggregateValueNode;
    node.list.field.set('members');
    expect(committed).toEqual({ field: 'members', aggregate: { mode: 'count' } });

    node.list.field.set('scores');
    expect(committed).toEqual({ field: 'scores', aggregate: { mode: 'count' } });
    expect(committed).not.toHaveProperty('arrayOperator');
  });

  test('scalar list aggregates offer their kind modes and omit element column/condition', () => {
    const scores = value({
      field: 'scores',
      aggregate: { mode: 'sum' },
    } as ValueExpression) as AggregateValueNode;
    expect(scores.valid).toBe(true);
    expect(scores.list.field.valid).toBe(true);
    expect(scores.list.condition).toBeUndefined();
    expect(scores.field).toBeUndefined();
    expect(scores.mode.options.map((o) => o.value)).toEqual([
      'sum',
      'avg',
      'count',
      'min',
      'max',
      'distinct',
      'pick',
    ]);
  });

  test('handles malformed non-string aggregate field without throwing', () => {
    const malformed = value({
      field: 123,
      aggregate: { mode: 'count' },
    } as unknown as ValueExpression) as AggregateValueNode;
    expect(malformed.kind).toBe('aggregate');
    expect(malformed.list.field.valid).toBe(false);
    expect(malformed.valid).toBe(false);
  });

  test("a pick is the window's values: one for take 1, else a list, of any kind", () => {
    const one = value({
      field: 'deals',
      aggregate: { mode: 'pick', field: 'stage' },
      orderBy: [{ field: 'amount', dir: 'desc' }],
      take: 1,
    } as ValueExpression) as AggregateValueNode;
    expect(one.issues).toEqual([]);
    expect(one.valid).toBe(true);
    expect(one.mode.options.map((o) => o.value)).toContain('pick');
    expect(one.type).toMatchObject({ kind: 'String', isList: false, nullable: true });

    const top = value({
      field: 'deals',
      aggregate: { mode: 'pick', field: 'stage' },
      orderBy: [{ field: 'amount', dir: 'desc' }],
      take: 3,
    } as ValueExpression) as AggregateValueNode;
    expect(top.issues).toEqual([]);
    expect(top.type).toMatchObject({ kind: 'String', isList: true });
  });

  test('a column that the mode cannot read resets it to count', () => {
    (value(sum) as AggregateValueNode).field?.set('stage');
    expect(committed).toEqual({ field: 'deals', aggregate: { mode: 'count', field: 'stage' } });
  });

  test('a Json column offers sum, avg, count and pick and keeps sum on column switch', () => {
    const jsonView = resolve(
      withAllRelations({
        maps: {
          app: {
            models: {
              Account: { fields: { deals: { kind: 'object', type: 'Deal', isList: true } } },
              Deal: {
                fields: {
                  amount: { kind: 'scalar', type: 'Float' },
                  metadata: { kind: 'scalar', type: 'Json' },
                },
              },
            },
          },
        },
        mapName: 'app',
        model: 'Account',
      }),
    );
    const jsonFields = describeScopeFields(viewRoot(jsonView));
    const jsonNode = buildValueExpressionRoot(
      { field: 'deals', aggregate: { mode: 'sum', field: 'metadata' } } as ValueExpression,
      {
        view: jsonView,
        fields: jsonFields,
        commit: (next) => {
          committed = next;
        },
      },
    ) as AggregateValueNode;
    expect(jsonNode.mode.options.map((o) => o.value)).toEqual(['sum', 'avg', 'count', 'pick']);
    expect(jsonNode.type).toEqual({ kind: 'Float', isList: false, nullable: false });

    const fromAmount = buildValueExpressionRoot(sum, {
      view: jsonView,
      fields: jsonFields,
      commit: (next) => {
        committed = next;
      },
    }) as AggregateValueNode;
    fromAmount.field?.set('metadata');
    expect(committed).toEqual({ field: 'deals', aggregate: { mode: 'sum', field: 'metadata' } });
  });

  test('editing its element condition writes the aggregate without a comparison', () => {
    const node = value(sum) as AggregateValueNode;
    node.list.condition?.addRule();
    expect(committed).toMatchObject({
      field: 'deals',
      aggregate: { mode: 'sum', field: 'amount' },
    });
    expect(committed).not.toHaveProperty('operator');
    expect(committed).not.toHaveProperty('value');
  });
});

describe('if / then / else, lists, shapes, and label overrides', () => {
  test("an if's condition is the condition builder; else can be added", () => {
    const node = value({ if: { all: [] }, then: 1 } as ValueExpression) as IfValueNode;
    expect(node.if.kind).toBe('group');
    expect(node.then.kind).toBe('literal');
    node.addElse?.();
    expect(committed).toEqual({ if: { all: [] }, then: 1, else: '' });
  });

  test('a type that disagrees across branches is reported at the branch', () => {
    const node = value({ if: { all: [] }, then: 1, else: 'x' } as ValueExpression) as IfValueNode;
    expect(node.type).toBeNull();
    expect([...node.issues, ...(node.else?.issues ?? [])].map((i) => i.code)).toContain(
      'value_type_mismatch',
    );
  });

  test('a list adds, removes, dedupes items, and does not offer nested list shape on items', () => {
    const node = value([1, 2] as ValueExpression) as ListValueNode;
    expect(node.items[0].shape.options.map((o) => o.value)).not.toContain('list');
    node.addItem();
    expect(committed).toEqual([1, 2, '']);
    node.items[0].remove?.();
    expect(committed).toEqual([2]);
    node.distinct.set(true);
    expect(committed).toEqual({ list: [1, 2], distinct: true });
  });

  test('keeps a loaded shape visible at maxDepth and honors surfaceOpts.controlLabels', () => {
    const deep = value(
      { if: { all: [] }, then: 'a' } as ValueExpression,
      { maxDepth: 0 },
      { controlLabels: { valueShape: { if: 'Conditional', literal: 'Constant' } } },
    ) as IfValueNode;
    expect(deep.shape.options.find((o) => o.value === 'if')?.label).toBe('Conditional');
    expect(deep.shape.options.find((o) => o.value === 'literal')?.label).toBe('Constant');
  });

  test('the shape picker swaps a value for a blank of the shape', () => {
    value('x').shape.set('aggregate');
    expect(committed).toEqual({ field: '', aggregate: { mode: 'count' } });
    value('x').shape.set('field');
    expect(committed).toEqual({ path: '' });
    value('x').shape.set('bind');
    expect(committed).toEqual({ bind: '' });
  });

  test("the root reports the caller's acceptsType of its type and reflects it in valid", () => {
    const ok = value({ path: 'seats' } as ValueExpression, {
      acceptsType: (t: { kind: string | null }) => t.kind === 'Int',
    });
    expect(ok.accepted).toBe(true);
    expect(ok.valid).toBe(true);

    const rejected = value({ path: 'seats' } as ValueExpression, {
      acceptsType: (t: { kind: string | null }) => t.kind === 'String',
    });
    expect(rejected.accepted).toBe(false);
    expect(rejected.valid).toBe(false);
  });
});

describe('cleanValue', () => {
  test("stamps an if's condition from the lens, as the rule builder stamps a rule", () => {
    const cleaned = cleanValue(
      {
        if: { field: 'seats', operator: Operator.greaterThan, value: '10', __id: 'x' },
        then: 'big',
      } as ValueExpression,
      view.lens,
    );
    expect(cleaned).toEqual({
      if: { field: 'seats', operator: Operator.greaterThan, value: '10', coerceType: 'Int' },
      then: 'big',
    });
  });
});

describe('a categorization', () => {
  let cat: Categorization | undefined;
  const categorize = (
    c: Categorization,
    extra: Record<string, unknown> = {},
    surfaceOpts?: SurfaceOptions,
  ) =>
    buildCategorizationRoot(c, {
      view,
      fields,
      commit: (next) => {
        cat = next;
      },
      ...(surfaceOpts ? { surfaceOpts } : {}),
      ...extra,
    });
  const big = { field: 'seats', operator: Operator.greaterThan, value: 100 };
  const tiers: Categorization = {
    cases: [
      { if: big, then: 'enterprise' },
      { if: { field: 'seats', operator: Operator.lessThan, value: 10 }, then: { path: 'tier' } },
    ],
    default: 'standard',
  };

  test('builds each case as a condition and a value, types the result, and exposes valid', () => {
    const root = categorize(tiers);
    expect(root.cases).toHaveLength(2);
    expect(root.cases[0].if.kind).toBe('leaf');
    expect(root.cases[1].then.kind).toBe('field');
    expect(root.valid).toBe(true);
    expect(root.cases[0].valid).toBe(true);
    // `tier` may be null (not required), so the result may be.
    expect(root.type).toEqual({ kind: 'String', isList: false, nullable: true });
    expect(root.default?.kind).toBe('literal');
  });

  test('adds, reorders and removes cases', () => {
    categorize(tiers).addCase();
    expect(cat?.cases).toHaveLength(3);
    categorize(tiers).cases[1].moveUp?.();
    expect(cat?.cases[0].then).toEqual({ path: 'tier' });
    categorize(tiers).cases[0].remove();
    expect(cat?.cases).toHaveLength(1);
  });

  test("a case whose value disagrees with the cases before it carries that issue; the value's own issues stay on the value", () => {
    const mixed: Categorization = {
      cases: [
        { if: big, then: 'x' },
        { if: big, then: { path: 'seats' } },
      ],
    };
    const root = categorize(mixed);
    expect(root.type).toBeNull();
    expect(root.cases[1].issues.map((i) => i.code)).toContain('value_type_mismatch');
    expect(root.cases[1].valid).toBe(false);
    expect(root.cases[0].issues).toEqual([]);
    expect(root.cases[0].valid).toBe(true);
    const outside = categorize({ cases: [{ if: big, then: { path: 'nope' } }] });
    expect(outside.cases[0].then.issues.length).toBeGreaterThan(0);
    expect(outside.cases[0].then.valid).toBe(false);
    expect(outside.cases[0].issues).toEqual([]);
    expect(outside.cases[0].valid).toBe(true);
  });

  test('match labels come from CONTROL_LABELS.categorizationMatch and can be overridden', () => {
    const root = categorize(
      tiers,
      {},
      {
        controlLabels: { categorizationMatch: { first: 'First match', all: 'All matches' } },
      },
    );
    expect(root.match.options).toEqual([
      { value: 'first', label: 'First match' },
      { value: 'all', label: 'All matches' },
    ]);
    root.match.set('all');
    expect(cat?.match).toBe('all');
    categorize(tiers).removeDefault?.();
    expect(cat).not.toHaveProperty('default');
    expect(
      categorize(tiers, { acceptsType: (t: { kind: string | null }) => t.kind === 'String' }).valid,
    ).toBe(true);
    expect(
      categorize(tiers, { acceptsType: (t: { kind: string | null }) => t.kind === 'Int' }).valid,
    ).toBe(false);
  });

  test('handles malformed categorization input without throwing', () => {
    const badCases = categorize({ cases: 'x' } as unknown as Categorization);
    expect(badCases.cases).toEqual([]);
    expect(badCases.valid).toBe(false);

    const nullEntry = categorize({ cases: [null] } as unknown as Categorization);
    expect(nullEntry.cases).toHaveLength(1);
    expect(nullEntry.cases[0].valid).toBe(false);
    expect(nullEntry.cases[0].issues.length).toBeGreaterThan(0);
  });

  test('cleanCategorization cleans each case', () => {
    const cleaned = cleanCategorization(
      {
        cases: [
          {
            if: { field: 'seats', operator: Operator.equals, value: '5', __id: 'a' } as never,
            then: 1,
          },
        ],
      },
      view.lens,
    );
    expect(cleaned.cases[0].if).toEqual({
      field: 'seats',
      operator: Operator.equals,
      value: '5',
      coerceType: 'Int',
    });
  });
});
