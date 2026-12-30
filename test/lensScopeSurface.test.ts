import { describe, expect, test } from 'bun:test';
import type { FieldMap } from '@inixiative/json-rules';
import { keyBy } from 'es-toolkit';
import { lensScopeSurface } from '../src/schema/lensScopeSurface';
import { composeNarrowed, withAllRelations } from '../src/schema/surface';

const map: FieldMap = {
  models: {
    Recipient: {
      fields: {
        email: { kind: 'scalar', type: 'String' },
        role: { kind: 'enum', type: 'UserRole' },
        tags: { kind: 'scalar', type: 'String', isList: true },
        account: { kind: 'object', type: 'Account' },
        bookings: { kind: 'object', type: 'Booking', isList: true },
      },
    },
    Account: {
      fields: {
        industry: { kind: 'scalar', type: 'String' },
        owner: { kind: 'object', type: 'User' },
        // to-one back-reference: Recipient → Account → Recipient
        primaryContact: { kind: 'object', type: 'Recipient' },
        opportunities: { kind: 'object', type: 'Opportunity', isList: true },
      },
    },
    User: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        team: { kind: 'object', type: 'Team' },
        manager: { kind: 'object', type: 'User' },
      },
    },
    Team: {
      fields: {
        name: { kind: 'scalar', type: 'String' },
        region: { kind: 'object', type: 'Region' },
      },
    },
    Region: { fields: { name: { kind: 'scalar', type: 'String' } } },
    Opportunity: { fields: { amount: { kind: 'scalar', type: 'Int' } } },
    Booking: {
      fields: {
        status: { kind: 'scalar', type: 'String' },
        recipient: { kind: 'object', type: 'Recipient' },
      },
    },
  },
  enums: { UserRole: ['admin', 'member'] },
};

const source = { maps: { app: map }, mapName: 'app', model: 'Recipient' };
// What an app spells: the account chain and the booking loop, with the same chain
// below the loop's recipient.
const accountChain = {
  relations: {
    owner: { relations: { team: { relations: { region: {} } } } },
    opportunities: {},
  },
};
const lens = composeNarrowed({
  ...source,
  narrowing: {
    root: {
      relations: {
        account: accountChain,
        bookings: { relations: { recipient: { relations: { account: accountChain } } } },
      },
    },
  },
});

const surface = (opts = {}) => {
  const { values, arrays } = lensScopeSurface(lens, opts);
  return {
    values: keyBy(values, (value) => value.path),
    arrays: keyBy(arrays, (array) => array.path),
  };
};

describe('lensScopeSurface', () => {
  test('flattens to-one chains unbounded — no depth cap to configure', () => {
    const { values } = surface();
    expect(Object.keys(values).sort()).toEqual([
      'account.industry',
      'account.owner.name',
      'account.owner.team.name',
      'account.owner.team.region.name',
      'email',
      'role',
      'tags',
    ]);
    // four relation hops, reached without asking for a depth
    expect(values['account.owner.team.region.name']).toMatchObject({
      field: 'name',
      kind: 'String',
    });
    expect(values.role).toMatchObject({ kind: 'Enum', enumValues: ['admin', 'member'] });
  });

  test('a to-many relation becomes an array option and its subtree is not flattened', () => {
    const { values, arrays } = surface();
    expect(arrays.bookings).toEqual({
      path: 'bookings',
      at: 'bookings',
      field: 'bookings',
      label: 'bookings',
      relation: { mapName: 'app', modelName: 'Booking' },
    });
    expect(values['bookings.status']).toBeUndefined();
    expect(Object.keys(values).some((p) => p.startsWith('bookings.'))).toBe(false);
  });

  test('a to-many under a to-one prefix is an array option at its dotted path', () => {
    const { arrays } = surface();
    expect(arrays['account.opportunities']).toMatchObject({
      field: 'opportunities',
      relation: { mapName: 'app', modelName: 'Opportunity' },
    });
    expect(Object.keys(arrays).sort()).toEqual(['account.opportunities', 'bookings']);
  });

  test('the model defaults grow a tree — each model once, at its nearest reach', () => {
    const open = lensScopeSurface(composeNarrowed(withAllRelations(source)));
    // User is reached at account.owner, so neither its manager (User again) nor the
    // Recipient behind account.primaryContact (the anchor's own model) is reached again.
    expect(open.values.map((o) => o.path).sort()).toEqual([
      'account.industry',
      'account.owner.name',
      'account.owner.team.name',
      'account.owner.team.region.name',
      'email',
      'role',
      'tags',
    ]);
    expect(open.arrays.map((o) => o.path).sort()).toEqual(['account.opportunities', 'bookings']);
    // A second reach is spelled.
    const spelled = lensScopeSurface(
      composeNarrowed({
        ...source,
        narrowing: {
          root: {
            relations: { account: { relations: { owner: { relations: { manager: {} } } } } },
          },
        },
      }),
    );
    expect(spelled.values.map((o) => o.path)).toContain('account.owner.manager.name');
  });

  test('a model a spelled path leaves is not followed back', () => {
    const { values } = surface();
    expect(Object.keys(values).some((p) => p.startsWith('account.primaryContact'))).toBe(false);
    expect(Object.keys(values).some((p) => p.includes('.manager'))).toBe(false);
  });

  test('re-anchoring at an array yields the visit the lens shows there, nested arrays included', () => {
    const { at } = surface().arrays.bookings;
    const { values, arrays } = surface({ at });
    // paths are relative to the array element, not the outer anchor
    expect(Object.keys(values).sort()).toEqual([
      'recipient.account.industry',
      'recipient.account.owner.name',
      'recipient.account.owner.team.name',
      'recipient.account.owner.team.region.name',
      'recipient.email',
      'recipient.role',
      'recipient.tags',
      'status',
    ]);
    // Recipient.bookings was crossed to get here: a model-default edge is crossed once per
    // path, so the array does not reopen itself.
    expect(Object.keys(arrays).sort()).toEqual(['recipient.account.opportunities']);
    expect(arrays['recipient.account.opportunities'].at).toBe(
      'bookings.recipient.account.opportunities',
    );
  });

  test('a relation the lens does not turn on is neither a value nor an array', () => {
    const { values, arrays } = lensScopeSurface(composeNarrowed(source));
    expect(values.map((o) => o.path).sort()).toEqual(['email', 'role', 'tags']);
    expect(arrays).toEqual([]);
    const onlyAccount = lensScopeSurface(
      composeNarrowed({ ...source, narrowing: { root: { relations: { account: {} } } } }),
    );
    expect(onlyAccount.values.map((o) => o.path).sort()).toEqual([
      'account.industry',
      'email',
      'role',
      'tags',
    ]);
    expect(onlyAccount.arrays).toEqual([]);
  });

  test('a scalar list column stays a value, flagged isList', () => {
    const { values, arrays } = surface();
    expect(values.tags).toMatchObject({ field: 'tags', kind: 'String', isList: true });
    expect(arrays.tags).toBeUndefined();
    expect(values.email.isList).toBe(false);
  });

  test('labels override by path or model-rooted suffix for values and arrays alike', () => {
    const { values, arrays } = surface({
      labels: {
        models: {
          Booking: { label: 'Bookings' },
          'Recipient.email': { label: 'Email address' },
          'Account.owner.name': { label: 'Owner name' },
        },
        paths: {
          'account.opportunities': { label: 'Opportunities' },
        },
      },
    });
    expect(values.email.label).toBe('Email address');
    expect(values['account.owner.name'].label).toBe('Owner name');
    expect(arrays['account.opportunities'].label).toBe('Opportunities');
    expect(arrays.bookings.label).toBe('Bookings');
  });
});
