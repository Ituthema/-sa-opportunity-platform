/**
 * Request-local authorization decision.
 *
 * The WeakMap is module-private and keyed by the exact Astro locals object.
 * The stored decision is frozen, cannot be supplied by the browser, and is
 * never exposed as a mutable locals property.
 */
const authorizationDecisions = new WeakMap();

export function markAdminRequestAuthorized(locals, policy) {
  if (!locals || typeof locals !== "object") {
    throw new TypeError("Admin authorization requires request locals");
  }
  if (
    policy?.kind !== "permission" ||
    typeof policy.path !== "string" ||
    typeof policy.method !== "string" ||
    typeof policy.permission !== "string"
  ) {
    throw new TypeError("Admin authorization requires a registered permission policy");
  }
  if (authorizationDecisions.has(locals)) {
    throw new TypeError("Admin authorization decision is already set for this request");
  }

  authorizationDecisions.set(locals, Object.freeze({
    kind: "permission",
    path: policy.path,
    method: policy.method,
    permission: policy.permission,
  }));
}

export function getAdminRequestDecision(locals) {
  if (!locals || typeof locals !== "object") return null;
  return authorizationDecisions.get(locals) ?? null;
}

export function isAdminRequestAuthorized(locals, expectedPermission) {
  const decision = getAdminRequestDecision(locals);
  return Boolean(
    decision &&
    decision.kind === "permission" &&
    (expectedPermission === undefined || decision.permission === expectedPermission),
  );
}
