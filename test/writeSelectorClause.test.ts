import { describe, expect, test } from 'bun:test';
import type { Condition, FieldMap } from '@inixiative/json-rules';
import {
  type ArrayNode,
  buildRoot,
  type GroupNode,
  type LeafNode,
} from '../src/builder/buildNodes';
import {
  type Decoration,
  describeFacets,
  type Facet,
  leadingIdentityCount,
  writeSelectorClause,
} from '../src/schema/decoration';
import { describeScopeFields, resolve, viewRoot, withAllRelations } from '../src/schema/surface';

const text = { kind: 'scalar', type: 'String' } as const;
const map: FieldMap = {
  models: {
    User: { fields: { surveys: { kind: 'object', type: 'Survey', isList: true } } },
    Survey: { fields: { answer: text, question: text, status: text } },
  },
};
const lens = resolve(withAllRelations({ maps: { app: map }, mapName: 'app', model: 'User' }));
const is = (field: string, value: string) => ({ field, operator: 'equals', value }) as Condition;
const final = is('status', 'final');
const surveys: Facet = { path: 'surveys', label: 'Surveys', selectors: [{ field: 'question' }] };
const finalSurveys: Facet = { ...surveys, label: 'Final surveys', where: final };

/** An array rule put together by hand in the builder, so never put in a facet's shape by a load. */
const edit = (facet: Facet, ...rules: Condition[]) => {
  const decoration: Decoration = { facets: [facet] };
  const scope = viewRoot(lens);
  const fields = [...describeFacets(scope, decoration), ...describeScopeFields(scope)];
  let root: Condition = {
    all: [{ field: 'surveys', arrayOperator: 'any', condition: { all: rules } } as Condition],
  };
  const commit = (next: Condition) => {
    root = next;
  };
  const list = () =>
    (buildRoot(root, lens, fields, 4, commit, { decoration }) as GroupNode)
      .children[0] as ArrayNode;
  return {
    list,
    pick: (value: string | null) => list().setSelectorClause?.('question', value),
    picked: () => list().selectorClauses?.map((clause) => (clause as LeafNode).value?.current),
    rows: () =>
      list().condition?.children.map((row) => {
        const { field, value } = row as LeafNode;
        return `${field?.value} ${value?.current}`;
      }),
  };
};

describe('a pick in a rule built by hand', () => {
  test('is told from a row that is the same object', () => {
    const [q1, rows] = [is('question', 'Q1'), { all: [is('answer', 'yes')] }];
    const block: Condition = { all: [q1, rows, q1] };
    const node = { field: 'surveys', arrayOperator: 'any', condition: block } as Condition;
    expect(leadingIdentityCount(viewRoot(lens), surveys, node)).toBe(1);
  });

  test('takes the place of the one a condition saved without a group is', () => {
    const [q1, q2] = [is('question', 'Q1'), is('question', 'Q2')];
    expect(writeSelectorClause(surveys, q1, 'question', 'Q2')).toEqual({ all: [q2, { all: [] }] });
  });

  test('leaves the rule the facet its fixed where makes it, wherever that stands', () => {
    const rule = edit(finalSurveys, is('answer', 'yes'), final);
    rule.pick('Q1');
    expect(rule.list().hoist?.label).toBe('Final surveys');
    expect(rule.picked()).toEqual(['Q1']);
    expect(rule.rows()).toEqual(['answer yes']);
  });

  test('takes the place of the row on its field, though the fixed where comes last', () => {
    const rule = edit(finalSurveys, is('question', 'Q1'), final);
    rule.pick('Q2');
    expect(rule.picked()).toEqual(['Q2']);
    expect(rule.rows()).toEqual([]);
  });

  test('takes the place of the row on its field that ends the rule', () => {
    const rule = edit(finalSurveys, final, is('answer', 'yes'), is('question', 'Q1'));
    rule.pick('Q2');
    expect(rule.picked()).toEqual(['Q2']);
    expect(rule.rows()).toEqual(['answer yes']);
  });

  test('once cleared, leaves every other row on its field for the next pick', () => {
    const questions = ['Q1', 'Q2', 'Q3'].map((value) => is('question', value));
    const rule = edit(surveys, ...questions, { all: [is('answer', 'yes')] });
    rule.pick('Q4');
    rule.pick(null);
    rule.pick('Q5');
    expect(rule.picked()).toEqual(['Q5']);
    expect(rule.rows()?.slice(0, 2)).toEqual(['question Q2', 'question Q3']);
  });

  test('never takes the place of the fixed where, though that is on the same field', () => {
    const official: Facet = { ...surveys, label: 'Official', where: is('question', 'official') };
    const rule = edit(
      official,
      is('answer', 'yes'),
      is('question', 'official'),
      is('answer', 'no'),
    );
    rule.pick('Q1');
    expect(rule.list().hoist?.label).toBe('Official');
    expect(rule.picked()).toEqual(['Q1']);
    rule.pick(null);
    expect(rule.list().hoist?.label).toBe('Official');
    expect(rule.rows()).toEqual(['answer yes', 'answer no']);
  });

  test('shows as the pick, and the row that held the field before it goes', () => {
    const rule = edit(surveys, is('question', 'Q1'), is('answer', 'yes'), is('answer', 'no'));
    rule.pick('Q2');
    expect(rule.picked()).toEqual(['Q2']);
    expect(rule.rows()).toEqual(['answer yes', 'answer no']);
    rule.pick(null);
    expect(rule.picked()).toBeUndefined();
    expect(rule.rows()).toEqual(['answer yes', 'answer no']);
  });
});
