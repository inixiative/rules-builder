import type { AggregateMode } from '@inixiative/json-rules';
import { useState } from 'react';
import {
  type ArrayNode,
  type BuilderNode,
  type Decoration,
  type GroupNode,
  type IfNode,
  type LeafNode,
  type RuleBuilderSource,
  type ScopeOption,
  useRuleBuilder,
  type ValueControl,
  type ValueInputControl,
} from '../src';

/** Fold a picker option's icon into its label so a native <select> renders it
 *  (an <option> can't hold arbitrary markup). Field options carry `icon` from a
 *  {@link Decoration}; everywhere else it's absent and labels pass through. */
const iconize = (options: readonly { value: string; label: string; icon?: string }[]) =>
  options.map((o) => ({ value: o.value, label: o.icon ? `${o.icon}  ${o.label}` : o.label }));

/**
 * Reference renderer for the headless rule builder. Copy this file, swap the
 * plain elements for your design-system components, and style it. The lib hands
 * you `root` (what controls exist at each level + bound actions); everything here
 * is display — collapse, layout, inputs — and entirely yours to change.
 */

const sel: React.CSSProperties = {
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid #cbd5e1',
  fontSize: 13,
};
const row: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  alignItems: 'center',
  flexWrap: 'wrap',
};

type Group = { label: string; options: { value: string; label: string }[] };

/** Each enclosing element scope as an `<optgroup>` — `$$.` is the element this
 *  node's array sits in, `$$$.` the one outside that, up to the root row. */
const scopeGroups = (scopes?: ScopeOption[]): Group[] =>
  (scopes ?? []).map((s) => ({ label: `${s.prefix} ${s.label}`, options: iconize(s.options) }));

const Picker = ({
  ariaLabel,
  value,
  options,
  groups = [],
  onChange,
}: {
  ariaLabel: string;
  value?: string;
  options: { value: string; label: string }[];
  groups?: Group[];
  onChange: (v: string) => void;
}) => (
  <select
    aria-label={ariaLabel}
    style={sel}
    value={value ?? ''}
    onChange={(e) => onChange(e.target.value)}
  >
    <option value="" disabled>
      {ariaLabel}…
    </option>
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
    {groups.map((g) => (
      <optgroup key={g.label} label={g.label}>
        {g.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </optgroup>
    ))}
  </select>
);

type ValueInputProps = {
  value: Pick<ValueControl, 'current' | 'set' | 'options' | keyof ValueInputControl>;
};

const DateWindowInput = ({ value }: ValueInputProps) => {
  const dateWindow = value.dateWindow;
  if (!dateWindow) return null;
  if (!dateWindow.editable || !dateWindow.reference || !dateWindow.unit)
    return (
      <>
        <code>{JSON.stringify(value.current)}</code>
        <button type="button" onClick={dateWindow.reset}>
          reset
        </button>
      </>
    );
  return (
    <>
      <Picker
        ariaLabel="date reference"
        value={dateWindow.reference.value ?? ''}
        options={dateWindow.reference.options}
        onChange={dateWindow.reference.set}
      />
      {dateWindow.amount ? (
        <input
          aria-label="amount"
          type="number"
          min={1}
          style={sel}
          defaultValue={dateWindow.amount.value ?? ''}
          onChange={(e) => dateWindow.amount?.set(Number(e.target.value))}
        />
      ) : null}
      <Picker
        ariaLabel="unit"
        value={dateWindow.unit.value ?? ''}
        options={dateWindow.unit.options}
        onChange={dateWindow.unit.set}
      />
    </>
  );
};

const LiteralValue = ({ value }: ValueInputProps) => {
  const setText = (text: string) => value.set(value.parseText(text));
  switch (value.input) {
    case 'none':
      return null;
    case 'range': {
      const range = value.range;
      if (!range) return null;
      return (
        <>
          <input
            aria-label="value min"
            type={range.input}
            style={sel}
            value={range.from.text}
            onChange={(e) => range.from.set(e.target.value)}
          />
          <input
            aria-label="value max"
            type={range.input}
            style={sel}
            value={range.to.text}
            onChange={(e) => range.to.set(e.target.value)}
          />
        </>
      );
    }
    case 'multiSelect':
      return (
        <select
          aria-label="value"
          multiple
          style={sel}
          value={Array.isArray(value.current) ? value.current.map(String) : []}
          onChange={(e) => value.set(Array.from(e.target.selectedOptions, (o) => o.value))}
        >
          {(value.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case 'boolean':
      return (
        <Picker
          ariaLabel="value"
          value={value.text}
          options={value.booleanOptions ?? []}
          onChange={setText}
        />
      );
    case 'select':
      return (
        <Picker
          ariaLabel="value"
          value={value.text}
          options={value.options ?? []}
          onChange={setText}
        />
      );
    case 'dateWindow':
      return <DateWindowInput value={value} />;
    case 'dateValue':
      return (
        <>
          {value.dateForm ? (
            <Picker
              ariaLabel="date form"
              value={value.dateForm.value}
              options={value.dateForm.options}
              onChange={value.dateForm.set}
            />
          ) : null}
          {value.dateWindow ? (
            <DateWindowInput value={value} />
          ) : (
            <input
              aria-label="value"
              type="date"
              style={sel}
              value={value.text}
              onChange={(e) => setText(e.target.value)}
            />
          )}
        </>
      );
    case 'list':
      return (
        <input
          aria-label="value"
          style={sel}
          placeholder="a, b, c"
          defaultValue={value.text}
          onChange={(e) => setText(e.target.value)}
        />
      );
    default:
      return (
        <input
          aria-label="value"
          type={value.input}
          style={sel}
          value={value.text}
          onChange={(e) => setText(e.target.value)}
        />
      );
  }
};

const ValueField = ({ value }: { value: ValueControl }) => {
  if (value.input === 'none') return null;
  return (
    <>
      <Picker
        ariaLabel="value mode"
        value={value.mode}
        options={value.modeOptions}
        onChange={(m) => value.setMode(m as 'value' | 'path' | 'bind')}
      />
      {value.mode === 'path' && value.path ? (
        // `$.` is this row, `$$.` the enclosing element, … A saved bare path (a root-row
        // column) or any other spelling not offered is kept selectable as itself.
        <Picker
          ariaLabel="path"
          value={value.path.value}
          options={
            value.path.value &&
            !value.path.scopes.some((s) => s.options.some((o) => o.value === value.path?.value))
              ? [{ value: value.path.value, label: value.path.value }]
              : []
          }
          groups={scopeGroups(value.path.scopes)}
          onChange={value.path.set}
        />
      ) : value.mode === 'bind' ? (
        <input
          aria-label="bind"
          placeholder="bindName"
          style={sel}
          value={value.bind?.value ?? ''}
          onChange={(e) => value.bind?.set(e.target.value)}
        />
      ) : (
        <LiteralValue value={value} />
      )}
    </>
  );
};

const Leaf = ({ node }: { node: LeafNode }) => (
  <div style={row} data-depth={node.depth} aria-invalid={!node.valid}>
    <Picker
      ariaLabel="leaf kind"
      value={node.leafKind}
      options={[
        { value: 'field', label: 'field' },
        { value: 'boolean', label: 'true/false' },
      ]}
      onChange={(k) => node.setLeafKind(k as 'field' | 'boolean')}
    />
    {node.leafKind === 'boolean' && node.literal ? (
      <Picker
        ariaLabel="boolean value"
        value={String(node.literal.value)}
        options={[
          { value: 'true', label: 'true' },
          { value: 'false', label: 'false' },
        ]}
        onChange={(v) => node.literal?.set(v === 'true')}
      />
    ) : (
      node.field &&
      node.operator &&
      node.value && (
        <>
          <Picker
            ariaLabel="field"
            value={node.field.value}
            options={iconize(node.field.options)}
            groups={scopeGroups(node.scopes)}
            onChange={node.field.set}
          />
          {node.field.acceptsSubPath && node.field.setSubPath && (
            <input
              aria-label="json sub-path"
              placeholder="json.path"
              style={sel}
              value={node.field.subPath ?? ''}
              onChange={(e) => node.field?.setSubPath?.(e.target.value)}
            />
          )}
          <Picker
            ariaLabel="operator"
            value={node.operator.value}
            options={node.operator.options}
            onChange={node.operator.set}
          />
          <ValueField value={node.value} />
        </>
      )
    )}
    {!node.valid && <span style={{ color: '#c00', fontSize: 12 }}>✗</span>}
    <button
      type="button"
      aria-label="remove"
      style={{ border: 'none', background: 'none', cursor: 'pointer' }}
      onClick={node.remove}
    >
      ✕
    </button>
  </div>
);

const subLabel: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: '#64748b',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
};

/** A list/relation rule: field + arrayOperator (+ count) with nested filter/condition
 *  sub-builders scoped to the related model. */
const ArrayRule = ({ node }: { node: ArrayNode }) => (
  <div
    data-depth={node.depth}
    aria-invalid={!node.valid}
    style={{
      border: '1px solid #e2e8f0',
      borderLeft: '3px solid #7048e8',
      borderRadius: 8,
      padding: 10,
      display: 'grid',
      gap: 8,
      background: '#faf9ff',
    }}
  >
    <div style={row}>
      <Picker
        ariaLabel="field"
        value={node.field.value}
        options={iconize(node.field.options)}
        groups={scopeGroups(node.scopes)}
        onChange={node.field.set}
      />
      {node.arrayOperator && (
        <Picker
          ariaLabel="array operator"
          value={node.arrayOperator.value}
          options={node.arrayOperator.options}
          onChange={node.arrayOperator.set}
        />
      )}
      {node.aggregate && (
        <>
          <Picker
            ariaLabel="aggregate mode"
            value={node.aggregate.mode}
            options={node.aggregate.modeOptions}
            onChange={(m) => node.aggregate?.setMode(m as AggregateMode)}
          />
          <Picker
            ariaLabel="aggregate field"
            value={node.aggregate.field.value}
            options={node.aggregate.field.options}
            onChange={node.aggregate.field.set}
          />
          {node.aggregate.field.compilesToPrisma === false && (
            <span style={{ fontSize: 11, color: '#b45309' }} title="Json — check()-only">
              check()-only
            </span>
          )}
          <Picker
            ariaLabel="aggregate operator"
            value={node.aggregate.operator.value}
            options={node.aggregate.operator.options}
            onChange={node.aggregate.operator.set}
          />
          {node.aggregate.value.input !== 'none' && <LiteralValue value={node.aggregate.value} />}
        </>
      )}
      {node.count && (
        <input
          aria-label="count"
          type="number"
          style={{ ...sel, width: 80 }}
          value={node.count.value ?? ''}
          onChange={(e) =>
            node.count?.set(e.target.value === '' ? undefined : Number(e.target.value))
          }
        />
      )}
      {node.relation && (
        <span style={{ fontSize: 11, color: '#7048e8' }}>↪ {node.relation.modelName}</span>
      )}
      {!node.valid && <span style={{ color: '#c00', fontSize: 12 }}>✗</span>}
      <button
        type="button"
        aria-label="remove"
        style={{
          border: 'none',
          background: 'none',
          cursor: 'pointer',
          marginLeft: 'auto',
        }}
        onClick={node.remove}
      >
        ✕
      </button>
    </div>

    {node.condition && (
      <div style={{ display: 'grid', gap: 4 }}>
        <span style={subLabel}>
          {node.aggregate ? 'over elements where' : `${node.arrayOperator?.value} element matches`}
        </span>
        <Node node={node.condition} />
      </div>
    )}

    {node.filter &&
      (node.filter.children.length > 0 ? (
        <div style={{ display: 'grid', gap: 4 }}>
          <div style={row}>
            <span style={subLabel}>filter — only elements where</span>
            {node.removeFilter && (
              <button
                type="button"
                style={{
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  fontSize: 11,
                  color: '#64748b',
                }}
                onClick={node.removeFilter}
              >
                clear filter
              </button>
            )}
          </div>
          <Node node={node.filter} />
        </div>
      ) : (
        <button
          type="button"
          style={{ ...sel, justifySelf: 'start', color: '#64748b' }}
          onClick={node.filter.addRule}
        >
          + element filter
        </button>
      ))}
  </div>
);

const Group = ({ node }: { node: GroupNode }) => {
  const [collapsed, setCollapsed] = useState(false); // collapse is display state → yours
  return (
    <div
      style={{
        border: '1px solid #e2e8f0',
        borderLeft: `3px solid ${node.depth ? '#94a3b8' : '#3b5bdb'}`,
        borderRadius: 8,
        padding: 12,
        display: 'grid',
        gap: 8,
        marginLeft: node.depth ? 16 : 0,
        background: node.depth % 2 === 1 ? '#f8fafc' : '#fff',
      }}
    >
      <div style={row}>
        <button
          type="button"
          style={{ border: 'none', background: 'none', cursor: 'pointer' }}
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? '▸' : '▾'}
        </button>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: '#64748b',
            letterSpacing: '0.08em',
          }}
        >
          CONDITIONS — match
        </span>
        <Picker
          ariaLabel="match type"
          value={node.operator.value}
          options={node.operator.options}
          onChange={(v) => node.operator.set(v === 'any' ? 'any' : 'all')}
        />
        {node.remove && (
          <button
            type="button"
            aria-label="remove group"
            style={{ border: 'none', background: 'none', cursor: 'pointer' }}
            onClick={node.remove}
          >
            ✕
          </button>
        )}
      </div>
      {!collapsed && (
        <>
          {node.children.map((c) => (
            <Node key={c.id} node={c} />
          ))}
          <div style={row}>
            <button type="button" style={sel} onClick={node.addRule}>
              + rule
            </button>
            {node.canAddGroup && (
              <button type="button" style={sel} onClick={node.addGroup}>
                + group
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

/** An implication: `then` must hold where `if` does, `else` where it doesn't. */
const IfRule = ({ node }: { node: IfNode }) => (
  <div
    style={{
      ...row,
      flexDirection: 'column',
      alignItems: 'stretch',
      borderLeft: '2px solid #999',
      paddingLeft: 8,
    }}
  >
    <span>if</span>
    <Node node={node.if} />
    <span>then</span>
    <Node node={node.then} />
    {node.else && (
      <>
        <span>else</span>
        <Node node={node.else} />
      </>
    )}
    <div style={row}>
      {node.addElse && (
        <button type="button" style={sel} onClick={node.addElse}>
          + else
        </button>
      )}
      {node.removeElse && (
        <button type="button" style={sel} onClick={node.removeElse}>
          remove else
        </button>
      )}
      <button type="button" style={sel} onClick={node.remove}>
        remove
      </button>
    </div>
  </div>
);

const Node = ({ node }: { node: BuilderNode }) =>
  node.kind === 'group' ? (
    <Group node={node} />
  ) : node.kind === 'array' ? (
    <ArrayRule node={node} />
  ) : node.kind === 'if' ? (
    <IfRule node={node} />
  ) : (
    <Leaf node={node} />
  );

/** Render a descriptor tree. Pass `root` from useRuleBuilder — a group, a leaf, an array rule, or a
 *  `true`/`false` literal leaf (the root is never force-wrapped). */
export const RuleTree = ({ root }: { root: BuilderNode }) => <Node node={root} />;

/** Convenience: the headless hook + the reference renderer wired together. */
export const RuleEditor = ({
  source,
  sourceValues,
  rule,
  onChange,
  maxDepth,
  decoration,
}: {
  source: RuleBuilderSource;
  sourceValues?: import('@inixiative/json-rules').SourceValues[];
  rule?: import('@inixiative/json-rules').Condition;
  onChange?: (rule: import('@inixiative/json-rules').Condition) => void;
  maxDepth?: number;
  decoration?: Decoration;
}) => {
  const { root } = useRuleBuilder({
    source,
    sourceValues,
    defaultValue: rule,
    onChange,
    maxDepth,
    decoration,
  });
  return <RuleTree root={root} />;
};
