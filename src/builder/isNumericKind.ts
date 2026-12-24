import { type FieldKind, NUMERIC_KINDS } from '@inixiative/json-rules';

export const isNumericKind = (kind?: FieldKind): boolean =>
  kind !== undefined && NUMERIC_KINDS.includes(kind);
