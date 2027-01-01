import {
  type FieldKind,
  isDateExpr,
  NUMERIC_KINDS,
  type ValueExpression,
  type ValueShape,
} from '@inixiative/json-rules';
import type { AggregateControl, PickOption } from '../builder/buildNodes';
import { buildValueInputControl, ISO_DATE } from '../builder/buildValueInputControl';
import { labelledOptions } from '../builder/labelledOptions';
import type { ControlLabels } from '../schema/controlLabels';

export type LiteralKind = keyof ControlLabels['literalKind'];

export type LiteralKindControl = {
  value: LiteralKind;
  options: PickOption<LiteralKind>[];
  set: (kind: LiteralKind) => void;
};

const COERCED_KINDS: readonly FieldKind[] = ['DateTime', ...NUMERIC_KINDS];

const isCoercedKind = (kind: FieldKind | undefined): kind is FieldKind =>
  kind !== undefined && COERCED_KINDS.includes(kind);

// The literal as written: `{ value, coerceType }`'s inner value, or the bare expression.
const literalOf = (expr: unknown): { value: unknown; coerceType?: FieldKind } => {
  if (expr !== null && typeof expr === 'object' && !Array.isArray(expr) && 'value' in expr)
    return expr as { value: unknown; coerceType?: FieldKind };
  return { value: expr };
};

const defaultForLiteralKind = (kind: LiteralKind): ValueExpression => {
  switch (kind) {
    case 'string':
      return '';
    case 'number':
      return 0;
    case 'boolean':
      return true;
    case 'date':
      return { this: 'day' } as ValueExpression;
    case 'null':
      return null;
  }
};

const isEditableForCoerceType = (value: unknown, coerceType: FieldKind): boolean => {
  if (value === '' || value === undefined) return true;
  if (coerceType === 'DateTime')
    return isDateExpr(value) || (typeof value === 'string' && ISO_DATE.test(value));
  return (
    typeof value === 'number' ||
    (typeof value === 'string' && (value.trim() === '' || Number.isFinite(Number(value))))
  );
};

const literalKindOf = (value: unknown, coerceType?: FieldKind): LiteralKind => {
  if (coerceType === 'DateTime' || isDateExpr(value)) return 'date';
  if (coerceType && NUMERIC_KINDS.includes(coerceType)) return 'number';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (value === null) return 'null';
  return 'string';
};

const makeLiteralInput = (args: {
  current: unknown;
  shape: ValueShape;
  kind: FieldKind;
  valid?: boolean;
  set: (value: unknown) => void;
  controlLabels: ControlLabels;
}): AggregateControl['value'] => ({
  current: args.current,
  shape: args.shape,
  kind: args.kind,
  valid: args.valid ?? true,
  set: args.set,
  ...buildValueInputControl({
    current: args.current,
    shape: args.shape,
    kind: args.kind,
    set: args.set,
    labels: args.controlLabels,
  }),
});

export type LiteralValueFields = {
  literalKind?: LiteralKindControl;
  input?: AggregateControl['value'];
  coerceType?: FieldKind;
  raw: unknown;
};

export const buildLiteralFields = ({
  expr,
  unreadable,
  expectedKind,
  controlLabels,
  write,
}: {
  expr: ValueExpression;
  unreadable: boolean;
  expectedKind?: FieldKind;
  controlLabels: ControlLabels;
  write: (next: ValueExpression) => void;
}): LiteralValueFields => {
  if (unreadable) return { raw: expr };

  const literal = literalOf(expr);
  const targetStamp = isCoercedKind(expectedKind) ? expectedKind : undefined;
  const coerceType =
    targetStamp ?? (isCoercedKind(literal.coerceType) ? literal.coerceType : undefined);

  const literalKindControl = (kind: LiteralKind): LiteralKindControl | undefined =>
    targetStamp
      ? undefined
      : {
          value: kind,
          options: labelledOptions(controlLabels, 'literalKind'),
          set: (next) => write(defaultForLiteralKind(next)),
        };

  if (coerceType) {
    const editable = isEditableForCoerceType(literal.value, coerceType);
    const kind = literalKindOf(literal.value, coerceType);

    const writeStamped = (next: unknown) => {
      if (next === undefined || next === '') {
        // Under targetStamp, bare '' keeps the stamped input open; without targetStamp, keep a
        // transient coerced blank so clearing mid-edit doesn't flip the picker to plain text
        // (`cleanValue` strips empty coerced literals before save).
        write((targetStamp ? '' : { value: '', coerceType }) as ValueExpression);
        return;
      }
      if (isDateExpr(next)) {
        write(next as ValueExpression);
        return;
      }
      write({ value: String(next), coerceType } as ValueExpression);
    };

    if (!editable && !targetStamp)
      return { literalKind: literalKindControl(kind), coerceType, raw: literal.value };

    return {
      literalKind: literalKindControl(kind),
      coerceType,
      raw: literal.value,
      input: makeLiteralInput({
        current: editable && literal.value !== '' ? literal.value : undefined,
        shape: coerceType === 'DateTime' ? 'dateValue' : 'scalar',
        kind: coerceType,
        valid: editable || literal.value === null,
        set: writeStamped,
        controlLabels,
      }),
    };
  }

  // Opaque object literal (`{ value: { a: 1 } }`) — preserve read-only rather than clobbering.
  if (literal.value !== null && typeof literal.value === 'object' && !isDateExpr(literal.value))
    return { raw: literal.value };

  const kind = literalKindOf(literal.value);
  const literalKind = literalKindControl(kind);

  if (kind === 'null') return { literalKind, raw: null };

  if (kind === 'date') {
    const setDate = (next: unknown) => {
      if (isDateExpr(next)) {
        write(next as ValueExpression);
        return;
      }
      if (typeof next === 'string' && next !== '') {
        write({ value: next, coerceType: 'DateTime' } as ValueExpression);
        return;
      }
      write('');
    };
    const input = makeLiteralInput({
      current: literal.value,
      shape: 'dateValue',
      kind: 'DateTime',
      set: setDate,
      controlLabels,
    });
    // Switching an unstamped relative date to fixed keeps the fixed date picker open via a
    // transient coerced blank; `cleanValue` strips empty coerced literals before save.
    const dateForm =
      input.dateForm && isDateExpr(literal.value)
        ? {
            ...input.dateForm,
            set: (form: string) => {
              if (form === 'fixed') write({ value: '', coerceType: 'DateTime' } as ValueExpression);
              else input.dateForm?.set(form);
            },
          }
        : input.dateForm;
    return { literalKind, raw: literal.value, input: { ...input, dateForm } };
  }

  if (kind === 'number') {
    return {
      literalKind,
      raw: literal.value,
      input: makeLiteralInput({
        current: literal.value,
        shape: 'scalar',
        kind: 'Float',
        set: (next) => {
          if (typeof next === 'number') write(next);
        },
        controlLabels,
      }),
    };
  }

  if (kind === 'boolean') {
    return {
      literalKind,
      raw: literal.value,
      input: makeLiteralInput({
        current: literal.value,
        shape: 'scalar',
        kind: 'Boolean',
        set: (next) => {
          if (typeof next === 'boolean') write(next);
        },
        controlLabels,
      }),
    };
  }

  return {
    literalKind,
    raw: literal.value,
    input: makeLiteralInput({
      current: literal.value,
      shape: 'scalar',
      kind: 'String',
      set: (next) => write((next === undefined ? '' : String(next)) as ValueExpression),
      controlLabels,
    }),
  };
};
