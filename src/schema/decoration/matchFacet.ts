import type { Condition } from '@inixiative/json-rules';
import { groupChildren } from '../../core/tree';
import type { ViewAt } from '../surface';
import { canonical, isLeadingPrefix, isSubset } from './canonical';
import { facetId, scopedFacetId } from './facetId';
import { collectionSingleHop, resolvePath } from './facetPath';
import { whereConditions } from './identity';
import { fillVariables, templateOf, variableSlots } from './preset';
import { isSelectorClause, selectorsApply } from './selectorClause';
import { matchesValueField } from './typedValue';
import type { Decoration, Facet } from './types';

/**
 * The inverse of a facet: recognize a saved node as one of the decoration's facets
 * so `buildRoot` (and a renderer) collapses it back to the named entry. A leaf
 * matches on `field`; a collection matches when the node's leading condition block
 * equals the facet's fixed `where` (order/coercion-insensitive). Pure; `undefined`
 * when none matches.
 */
export const matchFacet = (
  scope: ViewAt,
  decoration: Decoration,
  node: Condition,
): Facet | undefined => {
  // `__facetId` (session meta, stripped before `value` emits) is the node's own
  // facet state: the facet's id when attached, `null` when detached to raw —
  // recognition suspends and the identity rows render as plain editable children —
  // and absent when the node is open to being searched, ingested and stamped.
  // The pin decides WHICH facet an ambiguous shape is — it never exempts the node
  // from being that shape. An edit that removes the identity must break the bind
  // honestly, so the pinned facet is structurally re-verified (against it alone,
  // stamp stripped so the check can't short-circuit); a stale or unresolvable
  // stamp falls through to the ordinary search.
  const stamped = (node as { __facetId?: unknown }).__facetId;
  if (stamped === null) return undefined;
  if (typeof stamped === 'string') {
    // Stamps are scope-qualified; one minted under another scope resolves to no
    // facet here and falls through to the ordinary search.
    const byId = decoration.facets.find((f) => scopedFacetId(scope, f) === stamped);
    if (byId) {
      const { __facetId: _f, ...bare } = node as Record<string, unknown>;
      if (matchFacet(scope, { ...decoration, facets: [byId] }, bare as Condition)) return byId;
    }
  }
  const rec = node as { field?: string; arrayOperator?: string; condition?: Condition };
  const children = groupChildren(node);
  const nodeKey = JSON.stringify(canonical(node));
  // Collection identities are subset-matched (order-tolerant); when several
  // facets' identities are contained in one block, the most specific wins.
  let best: Facet | undefined;
  let bestLead = -1;
  // A preset matches a node equal to its whole condition (coercion/order-insensitive)
  // once each variable slot takes the node's own value source — whole-node equality,
  // so it is the most specific claim and is settled before any path facet. Fewest
  // wildcard slots wins (a fixed `100` beats a variable on a `100` rule); an exact
  // tie — an ambiguous decoration, which validateDecoration reports — settles on
  // the id, so array order never decides which card a saved rule wears.
  let bestPreset: Facet | undefined;
  let bestPresetSlots = Number.POSITIVE_INFINITY;
  for (const facet of decoration.facets) {
    if (facet.condition === undefined) continue;
    const template = templateOf(facet);
    const slots = variableSlots(template);
    const filled = slots.length ? fillVariables(template, slots, node) : template;
    if (nodeKey !== JSON.stringify(canonical(filled))) continue;
    if (slots.length === 0) return facet;
    if (
      slots.length < bestPresetSlots ||
      (slots.length === bestPresetSlots && bestPreset && facetId(facet) < facetId(bestPreset))
    ) {
      bestPreset = facet;
      bestPresetSlots = slots.length;
    }
  }
  if (bestPreset) return bestPreset;
  for (const facet of decoration.facets) {
    if (facet.condition !== undefined) continue;
    const resolved = resolvePath(scope, facet.path);
    if (!resolved) continue;
    if (resolved.kind === 'leaf') {
      if (rec.field === facet.path && rec.arrayOperator === undefined) return facet;
      continue;
    }
    if (resolved.kind === 'branch') {
      // A branch is a group. Prefer the fixed `where` as identity; absent one, a
      // group whose leaf fields all sit under `prefix.` is the branch.
      if (!children) continue;
      const lead = whereConditions(facet.where);
      if (lead.length > 0) {
        // Identity is identity only when AND-ed: inside an `any` compound the
        // clause is a disjunct and means something else entirely — never a match.
        const conjoined = Array.isArray((node as { all?: Condition[] }).all);
        if (conjoined && isLeadingPrefix(lead, children)) return facet;
        continue;
      }
      const leaves = children.filter((c) => c && typeof c === 'object' && 'field' in c);
      if (
        leaves.length > 0 &&
        leaves.every((c) =>
          String((c as { field: string }).field).startsWith(`${resolved.prefix}.`),
        )
      )
        return facet;
      continue;
    }
    if (rec.field !== resolved.listPath) continue;
    // Recognition never crosses a model boundary: a multi-hop collection is a
    // picker seed only — the inner block is recognized natively at its own
    // scope by the model's facets, never by reaching down the chain from here.
    if (!collectionSingleHop(resolved)) continue;
    // Operators are editable defaults, not identity — only path + `where` count.
    const lead = whereConditions(facet.where);
    const destRec = rec.condition as { all?: Condition[]; any?: Condition[] } | undefined;
    // A fixed `where` is identity only when AND-ed, so the subset check below reads
    // `all` alone — an `any` group containing the where means something else.
    const destConds = destRec?.all ?? [];
    if (lead.length === 0) {
      // A whereless collection has no `where` block, so require the facet's OWN
      // marks to actually appear — otherwise any array node on this field would
      // mislabel as this facet. Marks, any of which suffices:
      //  - the element leaf among the group's conditions (flat legacy shape; the
      //    leaf may sit in whichever compound the toggle produced),
      //  - the element leaf inside a trailing rows group (the canonical shape —
      //    selector clauses leading, rows nested one level down),
      //  - a clause on a declared selector field (a picked-question-only rule has
      //    no answer leaf at all, yet is unmistakably this facet) — only where
      //    selectors apply, so a clause at the wrong hop level of a multi-hop
      //    facet never marks the node.
      // A whole-collection facet (no leaf, no selectors) has nothing to require.
      const leafName = resolved.elementLeaf?.split('.').pop();
      const valueNames =
        facet.typedValue && facet.selectors?.length
          ? [leafName, ...Object.values(facet.typedValue.types)].filter((n): n is string => !!n)
          : leafName
            ? [leafName]
            : [];
      const conds = rec.condition ? (groupChildren(rec.condition) ?? []) : [];
      const isLeafOn = (c: Condition) => {
        const field = c && typeof c === 'object' ? (c as { field?: unknown }).field : undefined;
        return typeof field === 'string' && valueNames.some((n) => matchesValueField(field, n));
      };
      const tail = conds[conds.length - 1];
      const tailRows = tail && typeof tail === 'object' ? (groupChildren(tail) ?? []) : [];
      const applies =
        !resolved.elementLeaf ||
        conds.some(isLeafOn) ||
        tailRows.some(isLeafOn) ||
        (selectorsApply(scope, facet) && conds.some((c) => isSelectorClause(facet, c)));
      if (applies && bestLead < 0) {
        best = facet;
        bestLead = 0;
      }
      continue;
    }
    if (isSubset(lead, destConds) && lead.length > bestLead) {
      best = facet;
      bestLead = lead.length;
    }
  }
  return best;
};
