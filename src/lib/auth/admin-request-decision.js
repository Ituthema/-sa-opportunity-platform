/**
 * Request-local authorization marker.
 *
 * A WeakSet binds the decision to the exact Astro locals object. A plain
 * mutable property would be forgeable by downstream route code or accidental
 * object mutation. Only the central middleware should call the marker writer.
 */
const authorizedLocals = new WeakSet();

export function markAdminRequestAuthorized(locals) {
  if (!locals || typeof locals !== "object") {
    throw new TypeError("Admin authorization requires request locals");
  }
  authorizedLocals.add(locals);
}

export function isAdminRequestAuthorized(locals) {
  return Boolean(locals && typeof locals === "object" && authorizedLocals.has(locals));
}
