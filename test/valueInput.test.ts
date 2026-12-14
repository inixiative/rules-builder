import { describe, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/field-map';
import type { Condition } from '@inixiative/json-rules';
import { buildRoot, type GroupNode, type LeafNode } from '../src/builder/buildNodes';
import { CONTROL_LABELS } from '../src/schema/controlLabels';
import {
  describeScopeFields,
  resolve,
  type SurfaceOptions,
  viewRoot,
  withAllRelations,
} from '../src/schema/surface';

const map: FieldMap = {
  models: {
    User: {
      fields: {
        joinedAt: { kind: 'scalar', type: 'DateTime' },
        tier: { kind: 'scalar', type: 'String' },
        score: { kind: 'scalar', type: 'Int' },
        active: { kind: 'scalar', type: 'Boolean' },
      },
    },
  },
};

const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));

const build = (rule: Record<string, unknown>, surfaceOpts: SurfaceOptions = {}) => {
  const commits: Condition[] = [];
  const root = buildRoot(
    { all: [rule] } as Condition,
    lens,
    describeScopeFields(viewRoot(lens), surfaceOpts),
    4,
    (next) => commits.push(next),
    { surfaceOpts },
  ) as GroupNode;
  const lastRule = () => (commits.at(-1) as { all: Record<string, unknown>[] }).all[0];
  return { root, leaf: root.children[0] as LeafNode, commits, lastRule };
};

const valueControlOf = (rule: Record<string, unknown>) => {
  const built = build(rule);
  const value = built.leaf.value;
  if (!value) throw new Error('no value control');
  return { ...built, value };
};

describe('the input a value takes', () => {
  test('follows the operator and the field kind', () => {
    const inputOf = (rule: Record<string, unknown>) => valueControlOf(rule).value.input;
    expect(inputOf({ field: 'score', operator: 'equals', value: 1 })).toBe('number');
    expect(inputOf({ field: 'tier', operator: 'equals', value: 'a' })).toBe('text');
    expect(inputOf({ field: 'active', operator: 'equals', value: true })).toBe('boolean');
    expect(inputOf({ field: 'tier', operator: 'in', value: [] })).toBe('list');
    expect(inputOf({ field: 'score', operator: 'between', value: [1, 5] })).toBe('range');
    expect(
      inputOf({ field: 'joinedAt', dateOperator: 'within', value: { ago: { days: 3 } } }),
    ).toBe('dateWindow');
    expect(inputOf({ field: 'joinedAt', dateOperator: 'before', value: '2026-01-01' })).toBe(
      'dateValue',
    );
  });

  test('parses typed text as the field reads it', () => {
    const number = valueControlOf({ field: 'score', operator: 'equals', value: 1 }).value;
    expect([number.parseText(''), number.parseText('x'), number.parseText('3')]).toEqual([
      undefined,
      undefined,
      3,
    ]);
    const list = valueControlOf({ field: 'tier', operator: 'in', value: [] }).value;
    expect(list.parseText('New York, Paris,')).toEqual(['New York', 'Paris']);
    const numbers = valueControlOf({ field: 'score', operator: 'in', value: [] }).value;
    expect(numbers.parseText('1, x, 3')).toEqual([1, 3]);
  });

  test('keeps the allowed values of a boolean field apart from its labelled choices', () => {
    const boolean = valueControlOf({ field: 'active', operator: 'equals', value: true }).value;
    expect(boolean.options).toBeUndefined();
  });

  test('shows only an ISO date as a date, and reads a boolean list', () => {
    const date = valueControlOf({
      field: 'joinedAt',
      operator: 'equals',
      value: 1709251200000,
    }).value;
    expect(date.text).toBe('1709251200000');
    const booleans = valueControlOf({ field: 'active', operator: 'in', value: [] }).value;
    expect(booleans.parseText('true, x, false')).toEqual([true, false]);
  });

  test('gives a boolean its labelled true and false', () => {
    const boolean = valueControlOf({ field: 'active', operator: 'equals', value: true }).value;
    expect(boolean.booleanOptions?.map((option) => option.label)).toEqual(['true', 'false']);
    expect([boolean.text, boolean.parseText('false')]).toEqual(['true', false]);
  });

  test('writes a range one end at a time', () => {
    const { value, lastRule } = valueControlOf({
      field: 'score',
      operator: 'between',
      value: [1, 5],
    });
    expect([value.range?.input, value.range?.from.text, value.range?.to.text]).toEqual([
      'number',
      '1',
      '5',
    ]);
    value.range?.from.set('2');
    expect(lastRule().value).toEqual([2, 5]);
  });
});

describe('saved field references', () => {
  test('only unlisted paths need their own option alongside scope groups', () => {
    const choices = (path: string) =>
      valueControlOf({ field: 'tier', operator: 'equals', path }).value.path?.options;
    expect(choices('tier')).toEqual([{ value: 'tier', label: 'tier' }]);
    expect(choices('removed')).toEqual([{ value: 'removed', label: 'removed' }]);
    expect(choices('$.tier')).toEqual([]);
    expect(choices('')).toEqual([]);
  });
});

describe('a date value', () => {
  test('is a fixed date until it is made relative', () => {
    const { value, lastRule } = valueControlOf({
      field: 'joinedAt',
      dateOperator: 'before',
      value: '2026-01-01T10:00:00Z',
    });
    expect([value.dateForm?.value, value.text, value.dateWindow]).toEqual([
      'fixed',
      '2026-01-01',
      undefined,
    ]);
    value.dateForm?.set('relative');
    expect(lastRule().value).toEqual({ ago: { days: 30 } });
  });

  test('edits a relative date with the date window', () => {
    const { value } = valueControlOf({
      field: 'joinedAt',
      dateOperator: 'before',
      value: { last: 'month' },
    });
    expect([value.dateForm?.value, value.dateWindow?.reference?.value]).toEqual([
      'relative',
      'last',
    ]);
  });
});

describe('a date window', () => {
  const windowOf = (current: unknown) => {
    const built = valueControlOf({ field: 'joinedAt', dateOperator: 'within', value: current });
    const window = built.value.dateWindow;
    if (!window) throw new Error('no date window');
    return { ...built, window };
  };

  test('keeps a rolling unit and writes any finite amount, leaving validity to json-rules', () => {
    const { window, commits, lastRule } = windowOf({ ago: { hours: 6 } });
    expect([window.unit?.value, window.amount?.value]).toEqual(['hours', 6]);
    window.amount?.set(Number.NaN);
    expect(commits).toHaveLength(0);
    window.amount?.set(1.5);
    expect(lastRule().value).toEqual({ ago: { hours: 1.5 } });
  });

  test('shows no window it was not given, and the first pick writes a whole one', () => {
    const { window, commits, lastRule } = windowOf(undefined);
    expect([
      window.editable,
      window.reference?.value,
      window.unit?.value,
      window.amount?.value,
    ]).toEqual([true, undefined, undefined, undefined]);
    expect(commits).toHaveLength(0);
    window.reference?.set('last');
    expect(lastRule().value).toEqual({ last: 'day' });
  });

  test('carries the unit across anchors', () => {
    const rolling = windowOf({ ago: { months: 3 } });
    rolling.window.reference?.set('last');
    expect(rolling.lastRule().value).toEqual({ last: 'month' });
    const period = windowOf({ last: 'isoWeek' });
    period.window.reference?.set('ahead');
    expect(period.lastRule().value).toEqual({ ahead: { weeks: 1 } });
  });

  test('offers every json-rules unit, labelled anchors, and no amount on a period', () => {
    const { window } = windowOf({ this: 'quarter' });
    expect(window.amount).toBeUndefined();
    expect(window.unit?.options.map((option) => option.value)).toContain('isoWeek');
    expect(window.reference?.options.find((option) => option.value === 'ago')?.label).toBe(
      CONTROL_LABELS.dateReference.ago,
    );
  });

  test('is not editable where the pickers cannot write it back, and resets', () => {
    for (const current of [
      { ago: { months: 1, days: 2 } },
      { start: { this: 'month' } },
      { ago: { days: 3 }, last: 'month' },
    ]) {
      const { window, commits, lastRule } = windowOf(current);
      expect([window.editable, window.reference]).toEqual([false, undefined]);
      expect(commits).toHaveLength(0);
      window.reset();
      expect(lastRule().value).toEqual({ ago: { days: 30 } });
    }
  });
});

describe('control labels', () => {
  test('label the group match, value modes and a literal leaf', () => {
    const { root } = build({ field: 'tier', operator: 'equals', value: 'a' });
    expect(root.operator.options.map((option) => option.label)).toEqual(['All of', 'Any of']);
    expect((root.children[0] as LeafNode).value?.modeOptions.map((option) => option.value)).toEqual(
      ['value', 'path', 'bind'],
    );
    const literal = buildRoot(
      { all: [true] } as Condition,
      lens,
      describeScopeFields(viewRoot(lens), {}),
      4,
      () => {},
    ) as GroupNode;
    expect(
      (literal.children[0] as LeafNode).literal?.options.map((option) => option.label),
    ).toEqual(['Always', 'Never']);
  });

  test('extra translation keys cannot introduce new group operators', () => {
    const groupOperator = { all: 'Both', neither: 'Neither' };
    const { root } = build(
      { field: 'joinedAt', operator: 'equals', value: '2026-01-01' },
      {
        controlLabels: { groupOperator },
      },
    );
    expect(root.operator.options.map((option) => option.value)).toEqual(['all', 'any']);
  });

  test('take a caller override per table', () => {
    const { root, leaf } = build(
      { field: 'joinedAt', dateOperator: 'within', value: { ago: { days: 3 } } },
      {
        controlLabels: { groupOperator: { any: 'Either' }, dateReference: { ago: 'les derniers' } },
      },
    );
    expect(root.operator.options.map((option) => option.label)).toEqual(['All of', 'Either']);
    expect(leaf.value?.dateWindow?.reference?.options[0]?.label).toBe('les derniers');
  });
});
