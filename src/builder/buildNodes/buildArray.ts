import {
  AGGREGATE_MODES,
  type Condition,
  type FieldKind,
  getAggregateOperators,
  isCompiledAggregateMode,
  NUMERIC_KINDS,
  picksOne,
  type ValueShape,
  validateRuleInLens,
  type WindowFields,
} from '@inixiative/json-rules';
import { isRedundantOptionalSubCondition } from '../../core/decorate';
import { asGroupRoot, groupChildren, type RulePath, removeNode, setNode } from '../../core/tree';
import { AGGREGATE_MODE_LABELS } from '../../schema/aggregateModeLabels';
import {
  consumedTopFields,
  describeFacets,
  facetElementLeaf,
  isPreset,
  leadingIdentityCount,
  leadingWhereCount,
  matchFacet,
  retargetTypedValueRows,
  scopedDecoration,
  selectorsApply,
  typedValueFieldFor,
  writeSelectorClause,
} from '../../schema/decoration';
import {
  type BuilderField,
  describeScopeFields,
  knownValueShape,
  listRelationScopeAt,
  operandClass,
  viewAt,
} from '../../schema/surface';
import { buildSortControl } from '../buildSortControl';
import { buildValueInputControl } from '../buildValueInputControl';
import { labelledOptions } from '../labelledOptions';
import { isAggregateNode, isGroupNode, ruleForField } from '../nodes';
import {
  aggregateComparedKind,
  aggregateModeOf,
  columnCompilesToPrisma,
  modeReadsColumn,
  modeReadsKind,
} from './aggregateColumns';
import { arrayCat, withWindowKey } from './arrayRule';
import { buildGroup } from './buildGroup';
import { buildNode } from './buildNode';
import { type Ctx, operatorLabel, type Rec } from './context';
import type { WindowControl } from './controls';
import { facetModeControl } from './facetMode';
import { hoistBadge } from './hoistBadge';
import { targetIssues, targetsOf } from './issues';
import { clearSyntheticEmpty, facetWarnWhenEmpty, nodeId, valueOptionsOf } from './nodeParts';
import type { ArrayNode, BuilderNode, GroupNode } from './nodeTypes';
import { presetVariables } from './presetVariables';
import { enclose, enclosingScopes, locate, type Scope, selectableFields } from './scope';

export const buildArray = (
  node: Condition,
  path: RulePath,
  depth: number,
  ctx: Ctx,
  scope: Scope,
): ArrayNode => {
  const rec = node as Rec;
  const fieldName = rec.field as string | undefined;
  const located = fieldName === undefined ? undefined : locate(fieldName, scope);
  const field = located?.frame.fields.find((f) => f.name === located.name);
  const op = rec.arrayOperator as string | undefined;
  const cat = arrayCat(op);
  // A dotted list field no picker offers (`account.contracts`, authored outside a branch)
  // still resolves its relation through the visits, so its subtree is built, not hidden.
  const dottedRelationScope =
    !field?.relation && located ? listRelationScopeAt(located.frame.at, located.name) : undefined;
  const rel = field?.relation ?? dottedRelationScope?.target;
  const isAggregate = isAggregateNode(node);
  const agg = (rec.aggregate ?? {}) as { mode?: string; field?: string };
  const aggMode = aggregateModeOf(agg.mode);

  // A hoisted collection facet: recognize the node so it renders as its named
  // entry (fixed leading `where` hidden, operator hidden-editable, leaf retyped).
  // An aggregate rule is never a PATH facet — it has no `arrayOperator`, which the
  // whereless-prefix heuristic would otherwise catch — but it can be a preset
  // (whole-node equality is shape-agnostic), so only presets are offered to it.
  const recognizable = !scope.decoration
    ? undefined
    : isAggregate
      ? { ...scope.decoration, facets: scope.decoration.facets.filter(isPreset) }
      : scope.decoration;
  const matchedFacet = recognizable ? matchFacet(scope.at, recognizable, node) : undefined;
  const overrideLeaf = matchedFacet
    ? facetElementLeaf(scope.at, matchedFacet, ctx.surfaceOpts)
    : undefined;
  // For a facet with `typedValue`, the active value field leads the element
  // fields so a row added to this node compares the value field matching the
  // picked option (or the path's own value field when unpicked/unlisted).
  const activeValueField = matchedFacet
    ? typedValueFieldFor(scope.at, matchedFacet, rec.condition as Condition | undefined)
    : undefined;

  // Elements belong to the related model → author condition/filter against the visit the
  // lens shows at the relation's path: its own columns, and only the relations turned on
  // there (a relation's target is never re-anchored as a bare lens, which turns none on).
  const relAt =
    dottedRelationScope?.at ??
    (located && rel ? viewAt(located.frame.at, located.name) : undefined);
  const relScope: Scope =
    relAt && rel
      ? (() => {
          const relFields = describeScopeFields(relAt, ctx.surfaceOpts);
          const retyped = overrideLeaf
            ? relFields.map((f) => (f.name === overrideLeaf.name ? { ...f, ...overrideLeaf } : f))
            : relFields;
          const relDecoration = scopedDecoration(ctx.decoration, rel.mapName, rel.modelName);
          const ancestors = [...scope.ancestors, scope];
          const promoteActive = (list: BuilderField[]): BuilderField[] =>
            activeValueField
              ? [
                  ...list.filter((f) => f.name === activeValueField),
                  ...list.filter((f) => f.name !== activeValueField),
                ]
              : list;
          if (!relDecoration)
            return { at: relAt, fields: promoteActive(retyped), ancestors, via: fieldName };
          // The scope's own facets lead its picker, except an active `typedValue`
          // field still leads so new rows seed on the active value field.
          const hoisted = describeFacets(relAt, relDecoration, ctx.surfaceOpts);
          const consumed = consumedTopFields(relDecoration);
          return {
            at: relAt,
            fields: promoteActive([
              ...hoisted,
              ...(consumed.size ? retyped.filter((f) => !consumed.has(f.name)) : retyped),
            ]),
            decoration: relDecoration,
            ancestors,
            via: fieldName,
          };
        })()
      : scope;

  // A nested condition/filter is a sub-tree: build it over its own root, and on
  // every commit splice the whole sub-condition back under the array rule's key.
  let selectorClauseNodes: BuilderNode[] | undefined;
  const buildSub = (key: 'condition' | 'filter'): GroupNode => {
    const rawSub = rec[key];
    const subRoot = asGroupRoot((rawSub as Condition | undefined) ?? { all: [] });
    // Facets apply in element conditions only — never filters or aggregate windows.
    const subScope =
      key === 'condition' && !isAggregate ? relScope : { ...relScope, decoration: undefined };
    const subCtx: Ctx = {
      ...ctx,
      root: subRoot,
      positiveIssues: undefined,
      commit: (next) => {
        if (isRedundantOptionalSubCondition(rec, key, next)) {
          const { [key]: _drop, ...rest } = rec;
          ctx.commit(setNode(ctx.root, path, rest as Condition));
          return;
        }
        ctx.commit(setNode(ctx.root, path, { ...rec, [key]: next } as Condition));
      },
    };
    // Canonical facet shape (identity leading + one trailing user-rows group): the
    // rows group IS the facet's editable surface — its toggle, paths, and adds are
    // real, and the identity is simply not part of the view. Any other matched
    // shape renders raw under the badge: nothing is hidden, so a toggle honestly
    // changes what the user sees — and breaks the bind — instead of silently
    // absorbing a hidden clause.
    if (key === 'condition' && matchedFacet) {
      // The identity block is the fixed `where` prefix plus the selector clauses
      // right after it — a selector-backed facet (survey question, badge name)
      // has user-picked identity the `where` machinery can't know about.
      const lead = leadingIdentityCount(scope.at, matchedFacet, node);
      const kids = (subRoot as { all?: Condition[] }).all ?? [];
      const tail = kids[lead];
      if (lead > 0 && kids.length === lead + 1 && tail && isGroupNode(tail)) {
        // Selector clauses get real builder nodes even though they sit OUTSIDE
        // the rows group — the renderer's selector dropdowns read and write
        // through them (value/options; a complex OR-block selector comes back as
        // a group), while the toggle below can only ever re-key the rows group.
        // Their remove routes through the write seam so both removal gestures
        // land on the same shape (unwrap included).
        const whereLead = leadingWhereCount(matchedFacet, node);
        const clauseSlice = kids.slice(whereLead, lead);
        const selectorCtx: Ctx = matchedFacet.typedValue
          ? {
              ...subCtx,
              commit: (next) =>
                subCtx.commit(
                  retargetTypedValueRows(scope.at, matchedFacet, next, relScope.fields),
                ),
            }
          : subCtx;
        selectorClauseNodes = clauseSlice.length
          ? clauseSlice.map((clause, i) => {
              const built = buildNode(clause, [whereLead + i], depth + 1, selectorCtx, subScope);
              // An OR-block clause carries its field on its (uniform) children.
              const clauseField =
                (clause as { field?: string }).field ??
                (groupChildren(clause)?.[0] as { field?: string } | undefined)?.field;
              return clauseField
                ? {
                    ...built,
                    remove: () =>
                      selectorCtx.commit(
                        writeSelectorClause(matchedFacet, subRoot, clauseField, null),
                      ),
                  }
                : built;
            })
          : undefined;
        // A condition surface is never removable (matching the sub-root contract):
        // without the override, the rows group's own remove would leak here and
        // delete every user row in one gesture, stranding the hidden identity.
        const inner = buildGroup(tail, [lead], depth + 1, subCtx, subScope);
        return {
          ...inner,
          warnWhenEmpty: facetWarnWhenEmpty(inner),
          // The rows group is the outer facet's surface: not removable, never re-badged.
          remove: undefined,
          hoist: undefined,
          atomic: undefined,
          facetMode: undefined,
          selectors: undefined,
          selectorClauses: undefined,
          setSelectorClause: undefined,
        };
      }
    }
    const builtSub = buildGroup(subRoot, [], depth + 1, subCtx, subScope);
    return clearSyntheticEmpty(rawSub, builtSub);
  };

  // Aggregate target: a column of the RELATED model the mode reads, offered when the element
  // relation resolves. A scalar list has no columns: the mode reads its elements.
  const aggTargetFields = rel ? relScope.fields.filter((f) => modeReadsColumn(f, aggMode)) : [];
  const aggTargetField = rel ? relScope.fields.find((f) => f.name === agg.field) : undefined;
  const aggTargetReadable = rel
    ? aggTargetField !== undefined && modeReadsColumn(aggTargetField, aggMode)
    : agg.field === undefined && modeReadsKind(field?.kind, aggMode);
  const elementKindOf = (column: BuilderField | undefined): FieldKind | undefined =>
    rel ? column?.kind : field?.kind;
  const aggSeveral = aggMode === 'pick' && !picksOne(rec as WindowFields);
  const aggComparedKind = aggregateComparedKind(
    aggMode,
    elementKindOf(aggTargetField),
    rec.coerceType,
  );
  // A list pick's `contains` takes one member of the list, not a substring.
  const aggValueShape = ((): ValueShape => {
    if (!rec.operator) return 'none';
    if (aggSeveral) return 'scalar';
    return knownValueShape(String(rec.operator), 'field') ?? 'none';
  })();
  const aggValueOptions =
    aggMode === 'pick' && rec.coerceType === undefined
      ? valueOptionsOf(rel ? aggTargetField : field)
      : undefined;
  const setAggregateValue = (v: unknown) =>
    ctx.commit(setNode(ctx.root, path, { ...rec, value: v } as Condition));
  // json-rules gives a mode's comparisons.
  const aggOperators = getAggregateOperators(aggMode, { list: aggSeveral });
  // The modes every declared target runs — json-rules decides (`pick` is check() only).
  const needsCompiled = targetsOf(ctx).some((t) => t !== 'check');
  const aggModes = AGGREGATE_MODES.filter(
    (m) => m === agg.mode || !needsCompiled || isCompiledAggregateMode(m),
  );
  // A changed mode, column, list or `take` can leave what json-rules refuses there. A column the
  // mode does not read goes. `coerceType` stays only while the mode reads the same column. The
  // operator goes, with what it is compared with (a value, a path or a binding), when the mode no
  // longer offers it or the pick turned from one value into a list or back (`contains` is a
  // substring of one value and a member of a list). What it is compared with goes alone when the
  // kind compared changed. An operator the catalog does not know (a persisted legacy rule) stays.
  const fitAggregate = (next: Rec, columns: BuilderField[] = relScope.fields): Condition => {
    const nextAgg = (next.aggregate ?? {}) as { mode?: string; field?: string };
    const mode = aggregateModeOf(nextAgg.mode);
    const named = columns.find((f) => f.name === nextAgg.field);
    const column = named && modeReadsColumn(named, mode) ? named : undefined;
    const sameRead =
      columns === relScope.fields && mode === aggMode && column?.name === aggTargetField?.name;
    const { operator, value, path: comparedPath, bind, coerceType, ...rest } = next;
    const several = mode === 'pick' && !picksOne(next as WindowFields);
    const keepsOperator =
      operator === undefined ||
      operandClass(String(operator), 'field') === undefined ||
      (several === aggSeveral &&
        getAggregateOperators(mode, { list: several }).includes(operator as never));
    const kind = aggregateComparedKind(
      mode,
      columns === relScope.fields ? elementKindOf(column) : undefined,
      sameRead ? coerceType : undefined,
    );
    const keepsCompared =
      keepsOperator &&
      (kind === aggComparedKind ||
        (kind !== undefined &&
          aggComparedKind !== undefined &&
          NUMERIC_KINDS.includes(kind) &&
          NUMERIC_KINDS.includes(aggComparedKind)));
    return {
      ...rest,
      aggregate: { mode, ...(column ? { field: column.name } : {}) },
      ...(sameRead && coerceType !== undefined ? { coerceType } : {}),
      ...(keepsOperator && operator !== undefined ? { operator } : {}),
      ...(keepsCompared && value !== undefined ? { value } : {}),
      ...(keepsCompared && comparedPath !== undefined ? { path: comparedPath } : {}),
      ...(keepsCompared && bind !== undefined ? { bind } : {}),
    } as Condition;
  };
  // A window (`filter`) on an aggregate, where every target takes one — json-rules decides.
  const aggregateFilter =
    isAggregate &&
    (rec.filter !== undefined ||
      !targetIssues(scope, { ...rec, filter: { all: [] } } as Rec as Condition, ctx).some((issue) =>
        issue.code.endsWith('_window'),
      ));

  // Built ahead of the node literal: `buildSub('condition')` is what fills
  // `selectorClauseNodes`, and the literal reads that capture further up.
  const conditionNode =
    rel && (isAggregate || cat === 'predicate' || cat === 'count')
      ? buildSub('condition')
      : undefined;
  const filterNode = rel && (!isAggregate || aggregateFilter) ? buildSub('filter') : undefined;

  // The selector seam exists only where every part of it is real: the facet's
  // selectors must apply here ({@link selectorsApply} — single-hop, non-preset),
  // and the node must actually render a condition surface. A presence node
  // (empty/notEmpty) has no condition — offering a write into a subtree the
  // engine ignores and the builder never shows would hide dead data in the rule.
  const selectorFacet =
    matchedFacet?.selectors?.length &&
    rel &&
    !isAggregate &&
    conditionNode !== undefined &&
    selectorsApply(scope.at, matchedFacet)
      ? matchedFacet
      : undefined;

  const built: ArrayNode = {
    kind: 'array',
    id: nodeId(node, path),
    path,
    depth,
    relation: rel,
    field: {
      value: fieldName,
      options: selectableFields(scope.fields).map((f) => ({
        value: f.name,
        label: f.label,
        icon: f.icon,
      })),
      set: (name) => {
        const at = locate(name, scope);
        const next = at?.frame.fields.find((f) => f.name === at.name);
        if (!next) return;
        const id = rec.__id ? { __id: rec.__id as string } : {};
        // In aggregate mode, re-pointing at another list relation keeps the aggregate
        // (mode/operator/value preserved) but clears the target field — its related
        // model changed. A non-list target falls back to the ordinary rule shape.
        if (isAggregate && next.isList && next.relation) {
          // The window went with the old list, so a pick is now a list: what no longer fits goes.
          ctx.commit(
            setNode(
              ctx.root,
              path,
              fitAggregate(
                {
                  field: name,
                  aggregate: { mode: aggMode },
                  ...(rec.operator !== undefined ? { operator: rec.operator } : {}),
                  ...(rec.value !== undefined ? { value: rec.value } : {}),
                  ...id,
                },
                [],
              ),
            ),
          );
          return;
        }
        ctx.commit(
          setNode(ctx.root, path, ruleForField({ ...next, name }, rec.__id as string | undefined)),
        );
      },
      valid: field !== undefined,
    },
    hoist: hoistBadge(matchedFacet, scope.fields, fieldName ?? ''),
    selectors: selectorFacet?.selectors,
    selectorClauses: selectorFacet ? selectorClauseNodes : undefined,
    setSelectorClause: selectorFacet
      ? (selectorField, value) => {
          if (!selectorFacet.selectors?.some((s) => s.field === selectorField)) return;
          if (value === null && rec.condition === undefined) return;
          const written = writeSelectorClause(
            selectorFacet,
            rec.condition as Condition | undefined,
            selectorField,
            value,
          );
          if (written === rec.condition) return;
          const next = selectorFacet.typedValue
            ? retargetTypedValueRows(scope.at, selectorFacet, written, relScope.fields)
            : written;
          ctx.commit(setNode(ctx.root, path, { ...rec, condition: next } as Condition));
        }
      : undefined,
    facetMode: facetModeControl(matchedFacet, rec, path, ctx),
    atomic: matchedFacet && isPreset(matchedFacet) ? true : undefined,
    // Element-mode operator: absent on an aggregate node (it carries `aggregate`).
    arrayOperator: isAggregate
      ? undefined
      : {
          value: op,
          options: (field?.operators.array ?? []).map((o) => ({
            value: o,
            label: operatorLabel(o, ctx),
          })),
          hidden: matchedFacet ? true : undefined,
          set: (nextOp) => {
            const nextCat = arrayCat(nextOp);
            const { count, condition, ...restRec } = rec;
            const out: Rec = { ...restRec, arrayOperator: nextOp };
            if (nextCat !== 'presence' && condition !== undefined) out.condition = condition;
            if (nextCat === 'count' && count !== undefined) out.count = count;
            ctx.commit(setNode(ctx.root, path, out as Condition));
          },
        },
    // Aggregate mode: sum/avg over the related list → a threshold comparison. The
    // element window is authored via `condition` (below), not a separate control.
    aggregate: isAggregate
      ? {
          mode: aggMode,
          modeOptions: aggModes.map((m) => ({ value: m, label: AGGREGATE_MODE_LABELS[m] })),
          setMode: (m) =>
            ctx.commit(
              setNode(ctx.root, path, fitAggregate({ ...rec, aggregate: { ...agg, mode: m } })),
            ),
          field: {
            value: agg.field,
            options: aggTargetFields.map((f) => ({
              value: f.name,
              label: f.label,
              icon: f.icon,
              compilesToPrisma: columnCompilesToPrisma(f, aggMode),
            })),
            set: (name) =>
              ctx.commit(
                setNode(
                  ctx.root,
                  path,
                  fitAggregate({ ...rec, aggregate: { ...agg, field: name } }),
                ),
              ),
            valid: aggTargetReadable,
            compilesToPrisma: aggTargetField
              ? columnCompilesToPrisma(aggTargetField, aggMode)
              : undefined,
          },
          operator: {
            value: rec.operator as string | undefined,
            options: aggOperators.map((o) => ({ value: o, label: operatorLabel(o, ctx) })),
            set: (nextOp) => {
              // A scalar ↔ range switch must not carry the old operand: `between`
              // over a bare number (or `equals` over a pair) is an invalid rule with
              // no visible cause. Same-class switches keep the value; an operator the
              // catalog does not know (a persisted legacy rule) leaves it alone.
              const prev =
                rec.operator === undefined
                  ? undefined
                  : operandClass(String(rec.operator), 'field');
              const next = operandClass(nextOp, 'field');
              const sameShape = prev === undefined || next === undefined || prev === next;
              const { value: _v, ...rest } = rec;
              ctx.commit(
                setNode(ctx.root, path, {
                  ...(sameShape ? rec : rest),
                  operator: nextOp,
                } as Condition),
              );
            },
          },
          value: {
            current: rec.value,
            shape: aggValueShape,
            kind: aggComparedKind,
            options: aggValueOptions,
            set: setAggregateValue,
            ...buildValueInputControl({
              current: rec.value,
              shape: aggValueShape,
              kind: aggComparedKind,
              options: aggValueOptions,
              set: setAggregateValue,
              labels: ctx.controlLabels,
            }),
          },
        }
      : undefined,
    count:
      !isAggregate && cat === 'count'
        ? {
            value: rec.count as number | undefined,
            set: (n) => ctx.commit(setNode(ctx.root, path, { ...rec, count: n } as Condition)),
          }
        : undefined,
    // Element predicate (element mode) OR aggregate window (aggregate mode) — both
    // ride the same `condition` sub-builder scoped to the related model.
    condition: conditionNode,
    // `filter` is authored windowing — on an aggregate, only where the targets take it.
    filter: filterNode,
    window:
      filterNode !== undefined
        ? {
            ...buildSortControl(
              (rec.orderBy as WindowControl['orderBy'] | undefined) ?? [],
              relScope.fields
                .filter((f) => !f.relation && !f.isList)
                .map((f) => ({ value: f.name, label: f.label })),
              labelledOptions(ctx.controlLabels, 'sortDirection'),
              (orderBy) =>
                ctx.commit(
                  setNode(
                    ctx.root,
                    path,
                    withWindowKey(rec, 'orderBy', orderBy.length ? orderBy : undefined),
                  ),
                ),
            ),
            take: rec.take as number | undefined,
            // On an aggregate `take` decides whether a pick is one value or a list.
            setTake: (n) => {
              const next = withWindowKey(rec, 'take', n);
              ctx.commit(setNode(ctx.root, path, isAggregate ? fitAggregate(next as Rec) : next));
            },
            skip: rec.skip as number | undefined,
            setSkip: (n) => ctx.commit(setNode(ctx.root, path, withWindowKey(rec, 'skip', n))),
          }
        : undefined,
    removeFilter:
      filterNode !== undefined
        ? () => {
            const { filter: _f, ...restRec } = rec;
            ctx.commit(setNode(ctx.root, path, restRec as Condition));
          }
        : undefined,
    scopes: enclosingScopes(scope, ctx),
    // The engine's gates, plus the aggregate target picker's own validity (a column the mode
    // reads).
    valid:
      validateRuleInLens(enclose(scope, node), ctx.view.lens).ok &&
      targetIssues(scope, node, ctx).length === 0 &&
      (!isAggregate || aggTargetReadable),
    // A root array rule has no parent to splice out of — deleting it clears to a
    // blank group, mirroring the leaf-root behavior.
    remove: () => ctx.commit(path.length ? removeNode(ctx.root, path) : { all: [] }),
  };
  return built.atomic && matchedFacet
    ? { ...built, variables: presetVariables(matchedFacet, built) }
    : built;
};
