import { type FieldKind, isDateExpr, NUMERIC_KINDS, type ValueShape } from '@inixiative/json-rules';
import type { ControlLabels } from '../schema/controlLabels';
import type { PickOption } from './buildNodes';
import { type DateWindowControl, describeDateWindow } from './describeDateWindow';
import { labelledOptions } from './labelledOptions';

/** The input a renderer draws for a value, decided from the operator's value shape, the field's
 *  kind and whether its values are a fixed set. */
export type ValueInput =
  | 'none'
  | 'text'
  | 'number'
  | 'date'
  | 'boolean'
  | 'select'
  | 'multiSelect'
  | 'list'
  | 'range'
  | 'dateValue'
  | 'dateWindow';

/** A text box's flavour: what a range's two ends are typed as. */
export type TextInput = 'text' | 'number' | 'date';

/** One end of a range, typed as text and written back as its kind. */
export type RangeEndControl = { text: string; set: (text: string) => void };

export type ValueInputControl = {
  input: ValueInput;
  /** The current value as an input shows it: a date as `yyyy-mm-dd`, a list joined with `, `,
   *  nothing as `''`. */
  text: string;
  /** Typed text as the value to `set`: `''` is no value; a number that does not parse is no
   *  value; a list splits on commas, dropping blanks (and, for numbers, what does not parse);
   *  `boolean` reads `'true'` / `'false'`. */
  parseText: (text: string) => unknown;
  /** `true` / `false` with their labels, for `boolean`. */
  options?: PickOption[];
  /** For `range`: the two ends and what they are typed as. */
  range?: { input: TextInput; from: RangeEndControl; to: RangeEndControl };
  /** For `dateValue`: a fixed date, or one relative to now (then `dateWindow` edits it). */
  dateKind?: { value: 'fixed' | 'relative'; options: PickOption[]; set: (kind: string) => void };
  /** For `dateWindow`, and a relative `dateValue`. */
  dateWindow?: DateWindowControl;
};

type DescribeValueInputArgs = {
  current: unknown;
  shape: ValueShape;
  kind?: FieldKind;
  options?: PickOption[];
  set: (value: unknown) => void;
  labels: ControlLabels;
};

const isNumericKind = (kind?: FieldKind) => kind !== undefined && NUMERIC_KINDS.includes(kind);

const inputOf = (shape: ValueShape, kind?: FieldKind, options?: PickOption[]): ValueInput => {
  if (shape === 'dateWindow') return 'dateWindow';
  if (shape === 'dateValue') return 'dateValue';
  if (shape === 'range' || shape === 'dateRange') return 'range';
  if (shape === 'array' || shape === 'dayList') return options ? 'multiSelect' : 'list';
  if (shape === 'string' || shape === 'pattern') return 'text';
  if (shape !== 'scalar' && shape !== 'ordered') return 'none';
  if (options) return 'select';
  if (kind === 'Boolean') return 'boolean';
  if (kind === 'DateTime') return 'date';
  if (isNumericKind(kind)) return 'number';
  return 'text';
};

const rangeInputOf = (shape: ValueShape, kind?: FieldKind): TextInput => {
  if (shape === 'dateRange' || kind === 'DateTime') return 'date';
  if (isNumericKind(kind)) return 'number';
  return 'text';
};

const numberOfText = (text: string): number | undefined => {
  if (text.trim() === '') return undefined;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
};

const parseScalarText = (text: string, input: TextInput): unknown => {
  if (input === 'number') return numberOfText(text);
  return text === '' ? undefined : text;
};

const parseListText = (text: string, kind?: FieldKind): unknown[] => {
  const items = text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!isNumericKind(kind)) return items;
  return items.flatMap((item) => numberOfText(item) ?? []);
};

const textOf = (current: unknown, asDate: boolean): string => {
  if (current == null) return '';
  if (Array.isArray(current)) return current.join(', ');
  if (typeof current === 'object') return '';
  const text = String(current);
  return asDate ? text.slice(0, 10) : text;
};

const describeRange = (
  current: unknown,
  input: TextInput,
  set: (value: unknown) => void,
): ValueInputControl['range'] => {
  const [from, to] = Array.isArray(current) ? current : [];
  const asDate = input === 'date';
  return {
    input,
    from: { text: textOf(from, asDate), set: (text) => set([parseScalarText(text, input), to]) },
    to: { text: textOf(to, asDate), set: (text) => set([from, parseScalarText(text, input)]) },
  };
};

const describeDateValue = (
  current: unknown,
  set: (value: unknown) => void,
  labels: ControlLabels,
): Pick<ValueInputControl, 'dateKind' | 'dateWindow'> => {
  const relative = isDateExpr(current);
  const dateKind: ValueInputControl['dateKind'] = {
    value: relative ? 'relative' : 'fixed',
    options: labelledOptions(labels.dateKind),
    set: (kind) => {
      if (kind === 'relative' && !relative)
        describeDateWindow(undefined, set, labels.dateAnchor).reset();
      if (kind === 'fixed' && relative) set(undefined);
    },
  };
  if (!relative) return { dateKind };
  return { dateKind, dateWindow: describeDateWindow(current, set, labels.dateAnchor) };
};

/** What a renderer needs to draw and write a value: the input, its text, and the parsing,
 *  range ends, date kind and date window that input takes. */
export const describeValueInput = ({
  current,
  shape,
  kind,
  options,
  set,
  labels,
}: DescribeValueInputArgs): ValueInputControl => {
  const input = inputOf(shape, kind, options);
  const asDate = input === 'date' || input === 'dateValue';
  const control: ValueInputControl = {
    input,
    text: textOf(current, asDate),
    parseText: (text) => parseScalarText(text, input === 'number' ? 'number' : 'text'),
  };
  if (input === 'list') return { ...control, parseText: (text) => parseListText(text, kind) };
  if (input === 'boolean')
    return {
      ...control,
      options: labelledOptions(labels.boolean),
      parseText: (text) => (text === '' ? undefined : text === 'true'),
    };
  if (input === 'range')
    return { ...control, range: describeRange(current, rangeInputOf(shape, kind), set) };
  if (input === 'dateValue') return { ...control, ...describeDateValue(current, set, labels) };
  if (input === 'dateWindow')
    return { ...control, dateWindow: describeDateWindow(current, set, labels.dateAnchor) };
  return control;
};
