import { ALL_KINDS, type FieldKind, type FieldMapEntry } from '@inixiative/json-rules';

const KNOWN_KINDS = new Set<string>(ALL_KINDS);

// Unknown (non-Prisma) types fall back to String so the field still gets operators.
export const fieldKindOf = (entry: FieldMapEntry): FieldKind =>
  entry.kind === 'enum'
    ? 'Enum'
    : KNOWN_KINDS.has(entry.type)
      ? (entry.type as FieldKind)
      : 'String';
