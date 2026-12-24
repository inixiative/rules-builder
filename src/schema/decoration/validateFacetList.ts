import { type Condition, validateRuleInLens } from '@inixiative/json-rules';
import { getNode, type RulePath } from '../../core/tree';
import {
  anchorPathOf,
  describeScopeFields,
  listRelationScopeAt,
  type ViewAt,
  viewRoot,
} from '../surface';
import { isLeadingPrefix, sameConditions } from './canonical';
import { facetId } from './facetId';
import {
  arrayTraversalCount,
  collectionSingleHop,
  facetTarget,
  hopAt,
  resolvePath,
} from './facetPath';
import { whereConditions } from './identity';
import {
  mapSlots,
  maskAt,
  presetSeed,
  templateOf,
  type VariableSlot,
  variableSlots,
} from './preset';
import type { Facet } from './types';

/** `node` as the engine meets it at `scope`: wrapped in the array rules that reach the
 *  scope's visit from the anchor (to-one hops fold into the array rule's dotted field).
 *  `undefined` for a scope not reached through a list (no array rule opens it). */
const encloseAt = (scope: ViewAt, node: Condition): Condition | undefined => {
  const scopeAnchorPath = anchorPathOf(scope);
  const hops = scopeAnchorPath ? scopeAnchorPath.split('.') : [];
  let at = viewRoot(scope.view);
  let pending: string[] = [];
  const arrays: string[] = [];
  for (const name of hops) {
    const hop = hopAt(at, name);
    if (!hop?.next) return undefined;
    pending.push(name);
    if (hop.entry.isList) {
      arrays.push(pending.join('.'));
      pending = [];
    }
    at = hop.next;
  }
  if (pending.length) return undefined;
  return arrays.reduceRight<Condition>(
    (inner, field) => ({ field, arrayOperator: 'any', condition: inner }) as Condition,
    node,
  );
};

/** Whether the field at a slot offers `option` at the visit the slot sits on — a sourced
 *  field's fetched set there, which the gate does not know. A field with no value set, an
 *  aggregate threshold or a slot the walk can't place offers anything. */
const slotOffers = (
  scope: ViewAt,
  template: Condition,
  path: RulePath,
  option: unknown,
): boolean => {
  if (typeof option !== 'string') return true;
  let at: ViewAt | undefined = scope;
  for (let i = 0; i < path.length && at; i++) {
    const seg = path[i];
    if (seg !== 'condition' && seg !== 'filter') continue;
    const owner = getNode(template, path.slice(0, i)) as { field?: string } | undefined;
    at = listRelationScopeAt(at, owner?.field)?.at;
  }
  const field = (getNode(template, path) as { field?: string; aggregate?: unknown } | undefined)
    ?.field;
  const leaf = getNode(template, path) as { aggregate?: unknown } | undefined;
  if (!at || !field || leaf?.aggregate !== undefined) return true;
  const segments = field.split('.');
  for (const seg of segments.slice(0, -1)) {
    at = hopAt(at, seg)?.next;
    if (!at) return true;
  }
  const allowed = describeScopeFields(at).find(
    (f) => f.name === segments[segments.length - 1],
  )?.enumValues;
  return !allowed || allowed.includes(option);
};

/** Whether the narrowed lens admits `rule` authored at `scope`. */
const admittedAt = (scope: ViewAt, rule: Condition): boolean => {
  const enclosed = encloseAt(scope, rule);
  return enclosed !== undefined && validateRuleInLens(enclosed, scope.view.lens).ok;
};

export const validateFacetList = (scope: ViewAt, list: Facet[], prefix: string): string[] => {
  const violations: string[] = [];
  const ids = new Set<string>();
  const byTarget = new Map<string, { facet: Facet; lead: Condition[] }[]>();
  const presets: { name: string; template: Condition; slots: VariableSlot[] }[] = [];

  for (const facet of list) {
    if (facet.condition !== undefined) {
      // A preset must be a valid rule against the lens as it inserts (defaults
      // filled, open slots left open), and every curated option must be admitted
      // in its slot — the lens owns the allowed set, so it is asked directly.
      const id = facetId(facet);
      const name = facet.label ?? id;
      if (ids.has(id)) violations.push(`duplicate facet id '${id}'`);
      ids.add(id);
      if (facet.selectors?.length)
        violations.push(
          `preset '${name}' cannot carry 'selectors' — its editable slots are variables`,
        );
      if (facet.typedValue)
        violations.push(
          `preset '${name}' cannot carry 'typedValue' — 'typedValue' applies only to single-hop collection facets`,
        );
      if (!admittedAt(scope, presetSeed(facet)))
        violations.push(`preset '${name}' is not a valid rule against the lens`);
      const template = templateOf(facet);
      const slots = variableSlots(template);
      for (const slot of slots)
        for (const option of slot.variable.options ?? []) {
          const withOption = mapSlots(template, slots, (s) =>
            s === slot ? { value: option } : {},
          );
          if (!admittedAt(scope, withOption) || !slotOffers(scope, template, slot.path, option))
            violations.push(
              `preset '${name}' option ${JSON.stringify(option)} at '${(getNode(template, slot.path) as { field?: string }).field}' is not allowed by the lens`,
            );
        }
      // Two presets over one body whose slot sets cross (neither contains the
      // other) both match the same saved rules with equal rank — ambiguous. Nested
      // slot sets rank (fewer wins); equal sets are one id (reported above).
      for (const other of presets) {
        const mine = new Set(slots.map((s) => JSON.stringify(s.path)));
        const theirs = new Set(other.slots.map((s) => JSON.stringify(s.path)));
        const nested =
          [...mine].every((p) => theirs.has(p)) || [...theirs].every((p) => mine.has(p));
        if (nested) continue;
        const union = [...slots, ...other.slots].map((s) => s.path);
        if (sameConditions([maskAt(template, union)], [maskAt(other.template, union)]))
          violations.push(
            `presets '${other.name}' and '${name}' are ambiguous: one body, crossing variable slots — a saved rule would match both`,
          );
      }
      presets.push({ name, template, slots });
      continue;
    }
    const resolved = resolvePath(scope, facet.path);
    if (!resolved) {
      violations.push(`facet '${facet.path}' does not resolve against the lens`);
      continue;
    }
    // A leaf facet ignores `where`/`defaultWhere` (they are collection concepts) —
    // and a `where` still folds into its id while its BuilderField keeps `name:
    // path`, so two leaf facets on the same path with different wheres emit two
    // identical picker options. Reject it outright.
    if (resolved.kind === 'leaf' && (facet.where || facet.defaultWhere))
      violations.push(
        `leaf facet '${facet.path}' cannot carry 'where'/'defaultWhere' — those are collection concepts`,
      );
    if (facet.typedValue) {
      if (
        resolved.kind !== 'collection' ||
        !collectionSingleHop(resolved) ||
        resolved.elementLeaf?.includes('.')
      ) {
        violations.push(
          `facet '${facet.path}' 'typedValue' applies only to single-hop collection facets with a direct element value field`,
        );
      } else {
        if (!facet.selectors?.length)
          violations.push(`facet '${facet.path}' 'typedValue' requires at least one selector`);
        for (const [typeKey, fieldName] of Object.entries(facet.typedValue.types)) {
          const hop = hopAt(resolved.targetAt, fieldName);
          if (!hop || hop.target)
            violations.push(
              `facet '${facet.path}' 'typedValue' maps '${typeKey}' to '${fieldName}', which is not a value field of its elements`,
            );
        }
      }
    }
    if (facet.defaultWhere) {
      const need = arrayTraversalCount(scope, facet.path);
      if (facet.defaultWhere.length !== need)
        violations.push(
          `facet '${facet.path}' has ${facet.defaultWhere.length} traversal operator(s) but the path crosses ${need} array boundary(ies)`,
        );
    }
    const id = facetId(facet);
    if (ids.has(id)) violations.push(`duplicate facet id '${id}'`);
    ids.add(id);
    const target = facetTarget(scope, facet);
    if (target === undefined) continue;
    const group = byTarget.get(target) ?? [];
    group.push({ facet, lead: whereConditions(facet.where) });
    byTarget.set(target, group);
  }

  for (const [target, group] of byTarget)
    for (let i = 0; i < group.length; i++)
      for (let j = 0; j < group.length; j++)
        // An empty lead is a catch-all, not a prefix — stricter projections
        // coexist with it and win on rehydration (most-specific-wins).
        if (i !== j && group[i].lead.length > 0 && isLeadingPrefix(group[i].lead, group[j].lead)) {
          violations.push(
            `facets on '${target}' collide: '${group[i].facet.label ?? facetId(group[i].facet)}' is a leading prefix of '${group[j].facet.label ?? facetId(group[j].facet)}' — rehydration would be ambiguous`,
          );
          break;
        }

  // A catch-all facet (selector on a field) plus stricter projections (fixed
  // wheres on that field) is sanctioned: a pick that completes the stricter
  // facet's identity rehydrates as it — deterministic refinement, not collision.

  return violations.map((v) => `${prefix}${v}`);
};
