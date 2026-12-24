import { resolve } from './resolve';
import type { RuleBuilderSource } from './source';
import type { LensView } from './view';
import { withAllRelations } from './withAllRelations';

/**
 * The view of a raw record: every column, and every relation turned on at the model defaults
 * ({@link withAllRelations}) — the tree json-rules grows from them, each model at its nearest
 * reach. What a permission or transition gates is the record itself, not a narrowed lens.
 */
export const rawView = (source: Omit<RuleBuilderSource, 'narrowing'>): LensView =>
  resolve(withAllRelations({ ...source, narrowing: undefined }));
