import { describe, expect, test } from 'bun:test';
import { createLens, type FieldMap } from '@inixiative/json-rules';
import { keyBy } from 'es-toolkit';
import {
  createView,
  describeScopeFields,
  type SurfaceOptions,
  valueShapeForOperator,
  viewRoot,
} from '../src/schema/surface';
import { openView } from './setup/open';

const map: FieldMap = {
  models: {
    User: {
      fields: {
        email: { kind: 'scalar', type: 'String' },
        age: { kind: 'scalar', type: 'Int' },
        role: { kind: 'enum', type: 'UserRole' },
        createdAt: { kind: 'scalar', type: 'DateTime' },
        posts: { kind: 'object', type: 'Post', isList: true },
      },
    },
    Post: {
      fields: {
        id: { kind: 'scalar', type: 'String' },
        title: { kind: 'scalar', type: 'String' },
      },
    },
  },
  enums: { UserRole: ['admin', 'member', 'guest'] },
};

const lens = openView({ maps: { app: map }, mapName: 'app', model: 'User' });
const fields = (opts: SurfaceOptions = {}) =>
  keyBy(describeScopeFields(viewRoot(lens), opts), (field) => field.name);

describe('describeScopeFields — operators by kind', () => {
  test('string field offers string operators (contains/startsWith), not array ops', () => {
    const f = fields().email;
    expect(f.kind).toBe('String');
    expect(f.operators.field).toContain('contains');
    expect(f.operators.field).toContain('startsWith');
    expect(f.operators.field).toContain('notStartsWith');
    expect(f.operators.field).toContain('notEndsWith');
    expect(f.operators.array).toEqual([]);
  });

  test('numeric field offers ordering operators but not string ones', () => {
    const f = fields().age;
    expect(f.operators.field).toContain('lessThan');
    expect(f.operators.field).toContain('between');
    expect(f.operators.field).not.toContain('contains'); // contains is string-only
  });

  test('enum field carries narrowed values and Enum kind', () => {
    const f = fields().role;
    expect(f.kind).toBe('Enum');
    expect(f.enumValues).toEqual(['admin', 'member', 'guest']);
    expect(f.operators.field).toContain('in');
  });

  test('date field offers date operators', () => {
    const f = fields().createdAt;
    expect(f.operators.date).toContain('before');
    expect(f.operators.date).toContain('within');
  });

  test('list relation offers array operators and a relation target', () => {
    const f = fields().posts;
    expect(f.isList).toBe(true);
    expect(f.operators.array).toContain('all');
    expect(f.relation).toEqual({ mapName: 'app', modelName: 'Post' });
  });
});

describe('describeScopeFields — target intersection', () => {
  test('matches is dropped when toPrisma is a required target', () => {
    const withPrisma = fields({ targets: ['check', 'toPrisma'] }).email;
    const checkOnly = fields({ targets: ['check'] }).email;
    expect(checkOnly.operators.field).toContain('matches');
    expect(withPrisma.operators.field).not.toContain('matches');
  });

  test('labels decorate field names', () => {
    const f = fields({ labels: { models: { 'User.email': { label: 'Email Address' } } } }).email;
    expect(f.label).toBe('Email Address');
  });
});

describe('describeScopeFields — pseudo-enums and unknown types', () => {
  test('a value-bearing scalar (hydrated table) surfaces enumValues but keeps its kind', () => {
    const m: FieldMap = {
      models: {
        User: {
          fields: { tier: { kind: 'scalar', type: 'String', values: ['gold', 'silver'] } },
        },
      },
    };
    const l = openView({ maps: { app: m }, mapName: 'app', model: 'User' });
    const f = describeScopeFields(viewRoot(l))[0];
    expect(f.enumValues).toEqual(['gold', 'silver']); // → select in the UI
    expect(f.kind).toBe('String'); // operators still string-based
    expect(f.operators.field).toContain('contains');
  });

  test('an unknown (non-Prisma) scalar type falls back to String operators, not empty', () => {
    const m: FieldMap = {
      models: { User: { fields: { handle: { kind: 'scalar', type: 'Citext' } } } },
    };
    const l = openView({ maps: { app: m }, mapName: 'app', model: 'User' });
    const f = describeScopeFields(viewRoot(l))[0];
    expect(f.kind).toBe('String');
    expect(f.operators.field.length).toBeGreaterThan(0);
  });

  test('an enum field reads map-level enum values when entry.values is absent, while non-enum fields do not', () => {
    const colliding: FieldMap = {
      models: {
        User: {
          fields: {
            role: { kind: 'enum', type: 'UserRole' },
            tag: { kind: 'scalar', type: 'UserRole' },
          },
        },
      },
      enums: { UserRole: ['admin', 'member', 'guest'] },
    };
    const lens = createLens({ maps: { app: colliding }, mapName: 'app', model: 'User' });
    const described = describeScopeFields(viewRoot(createView(lens)));
    expect(described.find((f) => f.name === 'role')?.enumValues).toEqual([
      'admin',
      'member',
      'guest',
    ]);
    expect(described.find((f) => f.name === 'tag')?.enumValues).toBeUndefined();
  });
});

describe('valueShapeForOperator drives the value slot', () => {
  test('maps operators to their value shapes', () => {
    expect(valueShapeForOperator('equals', 'field')).toBe('scalar');
    expect(valueShapeForOperator('between', 'field')).toBe('range');
    expect(valueShapeForOperator('between', 'date')).toBe('dateRange');
    expect(valueShapeForOperator('within', 'date')).toBe('dateWindow');
    expect(valueShapeForOperator('all', 'array')).toBe('predicate');
    expect(valueShapeForOperator('isEmpty', 'field')).toBe('none');
  });
});
