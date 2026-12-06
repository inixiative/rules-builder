import {
  isDateExpr,
  isPeriodExpr,
  isPeriodUnit,
  isRelativeUnit,
  namedPeriod,
  PERIOD_UNITS,
  type PeriodUnit,
  RELATIVE_UNITS,
  type RelativeUnit,
  type RelativeUnits,
  rollingExpr,
  rollingShift,
} from '@inixiative/json-rules';
import type { ControlLabels } from '../schema/controlLabels';
import type { PickOption } from './buildNodes';
import { labelledOptions } from './labelledOptions';

export type DateAnchor = keyof ControlLabels['dateAnchor'];

/** A relative date (`{ ago: { days: 30 } }`, `{ last: 'month' }`) as three pickers: the anchor,
 *  an amount for a rolling window, and the unit. A window these cannot write back exactly (two
 *  units, an edge, a bound amount) is not `editable`: show it as it is, with `reset`. */
export type DateWindowControl = {
  editable: boolean;
  reset: () => void;
  anchor?: { value: DateAnchor; options: PickOption[]; set: (anchor: string) => void };
  /** Rolling windows (`ago` / `ahead`) only; `set` writes a whole number above zero. */
  amount?: { value?: number; set: (amount: number) => void };
  unit?: { value: string; options: PickOption[]; set: (unit: string) => void };
};

const ROLLING_ANCHORS = ['ago', 'ahead'] as const;
const PERIOD_ANCHORS = ['this', 'last', 'next'] as const;
const ROLLING_UNITS: RelativeUnit[] = Object.keys(RELATIVE_UNITS).filter(isRelativeUnit);
const PERIOD_UNIT_NAMES: PeriodUnit[] = PERIOD_UNITS.filter(isPeriodUnit);
const ROLLING_UNIT_OPTIONS = ROLLING_UNITS.map((unit) => ({ value: unit, label: unit }));
const PERIOD_UNIT_OPTIONS = PERIOD_UNIT_NAMES.map((unit) => ({ value: unit, label: unit }));

type RollingWindow = {
  anchor: (typeof ROLLING_ANCHORS)[number];
  unit: RelativeUnit;
  amount?: number;
};
type PeriodWindow = { anchor: (typeof PERIOD_ANCHORS)[number]; unit: PeriodUnit };
type EditableWindow = RollingWindow | PeriodWindow;

const DEFAULT_WINDOW: RollingWindow = { anchor: 'ago', unit: 'days', amount: 30 };

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  values.some((known) => known === value);

const isRollingWindow = (window: EditableWindow): window is RollingWindow =>
  isOneOf(ROLLING_ANCHORS, window.anchor);

const editableWindowOf = (current: unknown): EditableWindow | null => {
  if (current == null) return DEFAULT_WINDOW;
  if (!isDateExpr(current)) return null;
  const rolling = rollingShift(current);
  if (rolling) {
    const [units, direction] = rolling;
    const entries = Object.entries(units);
    if (entries.length !== 1) return null;
    const [[unit, amount]] = entries as [[string, unknown]];
    if (!isRelativeUnit(unit)) return null;
    if (amount !== undefined && typeof amount !== 'number') return null;
    return { anchor: direction === -1 ? 'ago' : 'ahead', unit, amount };
  }
  if (!isPeriodExpr(current)) return null;
  const unit = namedPeriod(current);
  const anchor = PERIOD_ANCHORS.find((name) => name in current);
  if (!anchor || !isPeriodUnit(unit)) return null;
  return { anchor, unit };
};

const valueOfWindow = (window: EditableWindow): unknown => {
  if (!isRollingWindow(window)) return { [window.anchor]: window.unit };
  const units = { [window.unit]: window.amount } as RelativeUnits<number>;
  return rollingExpr(units, window.anchor === 'ago' ? -1 : 1);
};

const rollingUnitOfPeriod = (unit: PeriodUnit): RelativeUnit =>
  ROLLING_UNITS.find((rolling) => RELATIVE_UNITS[rolling].clock === unit) ?? 'weeks';

const withAnchor = (window: EditableWindow, anchor: string): EditableWindow | null => {
  if (isOneOf(PERIOD_ANCHORS, anchor)) {
    if (!isRollingWindow(window)) return { anchor, unit: window.unit };
    return { anchor, unit: RELATIVE_UNITS[window.unit].clock };
  }
  if (!isOneOf(ROLLING_ANCHORS, anchor)) return null;
  if (isRollingWindow(window)) return { ...window, anchor };
  return { anchor, unit: rollingUnitOfPeriod(window.unit), amount: 1 };
};

const withUnit = (window: EditableWindow, unit: string): EditableWindow | null => {
  if (isRollingWindow(window)) return isRelativeUnit(unit) ? { ...window, unit } : null;
  return isPeriodUnit(unit) ? { ...window, unit } : null;
};

/** The pickers for a relative date value, writing through `set`. */
export const describeDateWindow = (
  current: unknown,
  set: (value: unknown) => void,
  labels: ControlLabels['dateAnchor'],
): DateWindowControl => {
  const reset = () => set(valueOfWindow(DEFAULT_WINDOW));
  const window = editableWindowOf(current);
  if (!window) return { editable: false, reset };
  const write = (next: EditableWindow | null) => {
    if (next) set(valueOfWindow(next));
  };
  return {
    editable: true,
    reset,
    anchor: {
      value: window.anchor,
      options: labelledOptions(labels),
      set: (anchor) => write(withAnchor(window, anchor)),
    },
    amount: isRollingWindow(window)
      ? {
          value: window.amount,
          set: (amount) => {
            if (Number.isInteger(amount) && amount > 0) write({ ...window, amount });
          },
        }
      : undefined,
    unit: {
      value: window.unit,
      options: isRollingWindow(window) ? ROLLING_UNIT_OPTIONS : PERIOD_UNIT_OPTIONS,
      set: (unit) => write(withUnit(window, unit)),
    },
  };
};
