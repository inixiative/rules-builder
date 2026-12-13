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

export type DateReference = keyof ControlLabels['dateReference'];

/** A relative date (`{ ago: { days: 30 } }`, `{ last: 'month' }`) as three pickers: what it is
 *  relative to (`reference`), an amount for a rolling window, and the unit. With no value yet the
 *  pickers have no `value`, and the first pick writes a whole window. A window these cannot
 *  write back exactly (two units, an edge, a bound amount) is not `editable`: show it as it is,
 *  with `reset`. Whether an amount is allowed is json-rules' call: the leaf's `valid` says. */
export type DateWindowControl = {
  editable: boolean;
  reset: () => void;
  reference?: { value?: DateReference; options: PickOption[]; set: (reference: string) => void };
  /** Rolling windows (`ago` / `ahead`) only. */
  amount?: { value?: number; set: (amount: number) => void };
  unit?: { value?: string; options: PickOption[]; set: (unit: string) => void };
};

const ROLLING_REFERENCES = ['ago', 'ahead'] as const;
const PERIOD_REFERENCES = ['this', 'last', 'next'] as const;
const ROLLING_UNITS: RelativeUnit[] = Object.keys(RELATIVE_UNITS).filter(isRelativeUnit);
const PERIOD_UNIT_NAMES: PeriodUnit[] = PERIOD_UNITS.filter(isPeriodUnit);

type RollingWindow = {
  reference: (typeof ROLLING_REFERENCES)[number];
  unit: RelativeUnit;
  amount?: number;
};
type PeriodWindow = { reference: (typeof PERIOD_REFERENCES)[number]; unit: PeriodUnit };
type EditableWindow = RollingWindow | PeriodWindow;

const DEFAULT_WINDOW: RollingWindow = { reference: 'ago', unit: 'days', amount: 30 };

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  values.some((known) => known === value);

const isRollingWindow = (window: EditableWindow): window is RollingWindow =>
  isOneOf(ROLLING_REFERENCES, window.reference);

const editableWindowOf = (current: unknown): EditableWindow | null => {
  if (!isDateExpr(current) || Object.keys(current).length !== 1) return null;
  const rolling = rollingShift(current);
  if (rolling) {
    const [units, direction] = rolling;
    const entries = Object.entries(units);
    if (entries.length !== 1) return null;
    const [[unit, amount]] = entries as [[string, unknown]];
    if (!isRelativeUnit(unit)) return null;
    if (amount !== undefined && typeof amount !== 'number') return null;
    return { reference: direction === -1 ? 'ago' : 'ahead', unit, amount };
  }
  if (!isPeriodExpr(current)) return null;
  const unit = namedPeriod(current);
  const reference = PERIOD_REFERENCES.find((name) => name in current);
  if (!reference || !isPeriodUnit(unit)) return null;
  return { reference, unit };
};

const valueOfWindow = (window: EditableWindow): unknown => {
  if (!isRollingWindow(window)) return { [window.reference]: window.unit };
  const units = { [window.unit]: window.amount } as RelativeUnits<number>;
  return rollingExpr(units, window.reference === 'ago' ? -1 : 1);
};

const rollingUnitOfPeriod = (unit: PeriodUnit): RelativeUnit =>
  ROLLING_UNITS.find((rolling) => RELATIVE_UNITS[rolling].clock === unit) ?? 'weeks';

const withReference = (window: EditableWindow, reference: string): EditableWindow | null => {
  if (isOneOf(PERIOD_REFERENCES, reference)) {
    if (!isRollingWindow(window)) return { reference, unit: window.unit };
    return { reference, unit: RELATIVE_UNITS[window.unit].clock };
  }
  if (!isOneOf(ROLLING_REFERENCES, reference)) return null;
  if (isRollingWindow(window)) return { ...window, reference };
  return { reference, unit: rollingUnitOfPeriod(window.unit), amount: 1 };
};

const withUnit = (window: EditableWindow, unit: string): EditableWindow | null => {
  if (isRollingWindow(window)) return isRelativeUnit(unit) ? { ...window, unit } : null;
  return isPeriodUnit(unit) ? { ...window, unit } : null;
};

const unitOptions = (window: EditableWindow, labels: ControlLabels): PickOption[] => {
  if (isRollingWindow(window))
    return ROLLING_UNITS.map((unit) => ({ value: unit, label: labels.rollingUnit[unit] }));
  return PERIOD_UNIT_NAMES.map((unit) => ({ value: unit, label: labels.periodUnit[unit] }));
};

/** The pickers for a relative date value, writing through `set`. */
export const buildDateWindowControl = (
  current: unknown,
  set: (value: unknown) => void,
  labels: ControlLabels,
): DateWindowControl => {
  const reset = () => set(valueOfWindow(DEFAULT_WINDOW));
  const write = (next: EditableWindow | null) => {
    if (next) set(valueOfWindow(next));
  };
  const referenceOptions = labelledOptions(labels, 'dateReference');
  if (current == null)
    return {
      editable: true,
      reset,
      reference: {
        options: referenceOptions,
        set: (reference) => write(withReference(DEFAULT_WINDOW, reference)),
      },
      amount: {
        set: (amount) => {
          if (Number.isFinite(amount)) write({ ...DEFAULT_WINDOW, amount });
        },
      },
      unit: {
        options: unitOptions(DEFAULT_WINDOW, labels),
        set: (unit) => write(withUnit(DEFAULT_WINDOW, unit)),
      },
    };
  const window = editableWindowOf(current);
  if (!window) return { editable: false, reset };
  return {
    editable: true,
    reset,
    reference: {
      value: window.reference,
      options: referenceOptions,
      set: (reference) => write(withReference(window, reference)),
    },
    amount: isRollingWindow(window)
      ? {
          value: window.amount,
          set: (amount) => {
            if (Number.isFinite(amount)) write({ ...window, amount });
          },
        }
      : undefined,
    unit: {
      value: window.unit,
      options: unitOptions(window, labels),
      set: (unit) => write(withUnit(window, unit)),
    },
  };
};
