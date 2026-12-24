import { describe, expect, test } from 'bun:test';
import type { Condition } from '@inixiative/json-rules';
import { stripMeta, switchGroupOperator, trimEmptyGroups, withIds } from '../src/core/decorate';

const leaf = (field: string): Condition => ({ field, operator: 'equals', value: 1 }) as Condition;

describe('switchGroupOperator', () => {
  test('toggles all → any preserving children and id', () => {
    const node = {
      all: [leaf('a'), leaf('b')],
      __groupId: 'g1',
    } as unknown as Condition;
    const next = switchGroupOperator(node, 'any') as unknown as Record<string, unknown>;
    expect(next.any).toHaveLength(2);
    expect('all' in next).toBe(false);
    expect(next.__groupId).toBe('g1');
  });

  test('throws on a non-compound', () => {
    expect(() => switchGroupOperator(leaf('a'), 'any')).toThrow();
  });
});

describe('trimEmptyGroups', () => {
  test('drops redundant empty groups while preserving semantic empty groups', () => {
    const node = {
      all: [{ any: [] }, leaf('a'), { all: [] }],
    } as unknown as Condition;
    const trimmed = trimEmptyGroups(node) as unknown as { all: unknown[] };
    expect(trimmed.all).toEqual([{ any: [] }, leaf('a')]);
    expect(trimEmptyGroups({ all: [{ all: [] }] } as unknown as Condition)).toBeUndefined();
    expect(trimEmptyGroups({ all: [{ any: [] }] } as unknown as Condition)).toEqual({
      all: [{ any: [] }],
    });
    expect(trimEmptyGroups({ any: [] } as unknown as Condition)).toEqual({ any: [] });
  });

  test('preserves array condition and semantic filter while dropping redundant empty filter', () => {
    const node = {
      all: [
        {
          field: 'orders',
          arrayOperator: 'any',
          condition: { all: [] },
          filter: { any: [] },
        },
        {
          field: 'orders',
          arrayOperator: 'notEmpty',
          filter: { all: [] },
        },
        {
          field: 'orders',
          arrayOperator: 'empty',
          condition: { all: [] },
        },
      ],
    } as unknown as Condition;
    const trimmed = trimEmptyGroups(node) as unknown as {
      all: Record<string, unknown>[];
    };
    expect(trimmed.all).toEqual([
      {
        field: 'orders',
        arrayOperator: 'any',
        condition: { all: [] },
        filter: { any: [] },
      },
      { field: 'orders', arrayOperator: 'notEmpty' },
      { field: 'orders', arrayOperator: 'empty', condition: { all: [] } },
    ]);
  });

  test('keeps a non-empty nested condition and drops its redundant empty groups', () => {
    const node = {
      all: [
        {
          field: 'orders',
          arrayOperator: 'any',
          condition: { all: [leaf('total'), { all: [] }] },
        },
      ],
    } as unknown as Condition;
    const trimmed = trimEmptyGroups(node) as unknown as {
      all: { condition: { all: unknown[] } }[];
    };
    expect(trimmed.all[0].condition.all).toHaveLength(1);
  });
});

describe('stripMeta', () => {
  test('removes __id/__groupId deeply, leaving a clean Condition', () => {
    const node = {
      all: [{ field: 'a', operator: 'equals', value: 1, __id: 'r1' }],
      __groupId: 'g1',
    } as unknown as Condition;
    const clean = stripMeta(node) as unknown as Record<string, unknown>;
    expect('__groupId' in clean).toBe(false);
    expect('__id' in (clean.all as Record<string, unknown>[])[0]).toBe(false);
    expect((clean.all as Record<string, unknown>[])[0]).toEqual({
      field: 'a',
      operator: 'equals',
      value: 1,
    });
  });

  test('is artifact-agnostic — strips any _-prefixed key from an arbitrary tree', () => {
    const tree = {
      _wsId: 'w1',
      name: 'lens',
      models: { User: { _modelId: 'm1', fields: ['a'] } },
    };
    expect(stripMeta(tree)).toEqual({
      name: 'lens',
      models: { User: { fields: ['a'] } },
    });
  });

  test('keeps a Date and a RegExp value', () => {
    const value = [new Date('2026-01-01'), /abc/];
    expect(stripMeta({ field: 'a', value, __id: 'r1' } as Record<string, unknown>)).toEqual({
      field: 'a',
      value,
    });
  });
});

describe('editor boundary: decorate in, strip out → DB form stays clean', () => {
  test('stripMeta(withIds(clean)) deep-equals the original clean Condition', () => {
    const clean = {
      all: [
        { field: 'a', operator: 'equals', value: 1 },
        { any: [{ field: 'b', operator: 'equals', value: 2 }] },
      ],
    } as unknown as Condition;
    const decorated = withIds(
      clean,
      (() => {
        let n = 0;
        return () => `id${n++}`;
      })(),
    );
    // Decorated form carries ids (for React keys)...
    expect(JSON.stringify(decorated)).toContain('__groupId');
    // ...but the round-trip back out is byte-identical to what went in.
    expect(stripMeta(decorated)).toEqual(clean);
  });
});

describe('withIds', () => {
  test('assigns ids where missing and is idempotent', () => {
    let n = 0;
    const makeId = () => `id${n++}`;
    const node = {
      all: [leaf('a'), { any: [leaf('b')] }],
    } as unknown as Condition;
    const first = withIds(node, makeId);
    const firstJson = JSON.stringify(first);
    // Re-running with a fresh counter must NOT change existing ids.
    const second = withIds(first, () => `SHOULD_NOT_APPEAR`);
    expect(JSON.stringify(second)).toBe(firstJson);
    const rec = first as unknown as Record<string, unknown>;
    expect(rec.__groupId).toBeDefined();
    expect((rec.all as Record<string, unknown>[])[0].__id).toBeDefined();
  });

  test('recurses into an array rule’s nested condition & filter', () => {
    let n = 0;
    const node = {
      all: [
        {
          field: 'orders',
          arrayOperator: 'any',
          condition: { all: [leaf('total')] },
          filter: { all: [leaf('status')] },
        },
      ],
    } as unknown as Condition;
    const out = withIds(node, () => `id${n++}`) as unknown as {
      all: {
        __id: string;
        condition: { __groupId: string; all: { __id: string }[] };
        filter: { __groupId: string };
      }[];
    };
    const arr = out.all[0];
    expect(arr.__id).toBeDefined();
    expect(arr.condition.__groupId).toBeDefined();
    expect(arr.condition.all[0].__id).toBeDefined(); // nested leaf got an id
    expect(arr.filter.__groupId).toBeDefined();
  });
});

describe('withIds', () => {
  test('stamps the rules inside an if, a then and an else, as it does every other', () => {
    const rule = {
      all: [{ if: { all: [leaf('a')] }, then: leaf('b'), else: { any: [leaf('c'), true] } }],
    } as Condition;
    let id = 0;
    const stamped = withIds(rule, () => `id${id++}`);
    expect(JSON.stringify(stamped).match(/"__(group)?[iI]d":/g)).toHaveLength(7);
    expect(new Set(JSON.stringify(stamped).match(/id\d+/g)).size).toBe(7);
    expect(stripMeta(stamped)).toEqual(rule);
    expect(withIds(stamped, () => 'again')).toEqual(stamped);
  });
});
