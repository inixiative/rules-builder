// Rejects empty paths, leading/trailing dots, consecutive dots, unquoted brackets, and
// newlines inside quotes while accepting dotted names, bridge segments, and Json bracket keys.
const VALID_FIELD_PATH = /^[^.[\]]+(?:\.[^.[\]]+|\[(?:\d+|"[^"\r\n]*"|'[^'\r\n]*')\])*$/;
export const isValidFieldPath = (path: string): boolean =>
  typeof path === 'string' && VALID_FIELD_PATH.test(path);

// Canonical dotted relation path (no brackets, no leading/trailing/double dots).
export const CANONICAL_DOTTED_PATH = /^[^.[\]]+(?:\.[^.[\]]+)*$/;
