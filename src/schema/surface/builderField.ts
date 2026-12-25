import type {
  ArrayOperator,
  DateOperator,
  FieldKind,
  Operator,
  SourceOption,
} from '@inixiative/json-rules';

export type BuilderField = {
  name: string;
  label: string;
  /** Optional display glyph, carried from a {@link Decoration} hoisted entry. */
  icon?: string;
  kind: FieldKind;
  isList: boolean;
  relation?: { mapName: string; modelName: string };
  /** A to-one relation offered as its key (`team.id` as "Team"): picked by name, so no order or
   *  aggregate reads it. */
  isRelationKey?: boolean;
  isBridge: boolean;
  operators: { field: Operator[]; date: DateOperator[]; array: ArrayOperator[] };
  /** A hoisted collection entry seeds this whole `Condition` on select (an array
   *  node with a pre-filled `where`/operator) instead of the default `{field}` rule.
   *  Set by {@link Decoration}; absent for ordinary and leaf-hoisted fields. */
  seed?: import('@inixiative/json-rules').Condition;
  /** False for a hoist *resolver* field — present only so a seeded array node's
   *  dotted `field` resolves its relation, never offered in the picker. */
  selectable?: boolean;
  /** The surface's option set, each under the label the decoration gives its value, if any — a
   *  grouped source's options carry their partition keys in `groups` (index-aligned with
   *  `groupBy`). `enumValues`/`enumLabels` stay the flattened view for renderers that don't
   *  partition. */
  options?: readonly SourceOption[];
  /** The source's partition axes (dotted paths on this model, json-rules 2.18) —
   *  a sibling clause on an axis pins this field's options to that partition. */
  groupBy?: readonly string[];
  /** Present for enums and pseudo-enums (value-bearing fields) → render a select. */
  enumValues?: readonly string[];
  /** Human-readable labels for enum/sourced option values (value → label). */
  enumLabels?: Record<string, string>;
  /** A `Json` column: no declared sub-fields, but the kernel resolves a dotted JSON
   *  path on the operand — a renderer may let the user append a freeform sub-path. */
  acceptsSubPath?: boolean;
};

/** A column that holds one value: what a path names, a sort orders by and an aggregate reads. */
export const isValueColumn = (field: BuilderField): boolean =>
  !field.relation && !field.isRelationKey && !field.isList && !field.seed;
