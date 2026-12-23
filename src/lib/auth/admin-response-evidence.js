/**
 * Private built-Worker handshake used to prove the outer Worker and Astro
 * middleware share one module instance and the exact Request object.
 *
 * This is a verification probe, not an authorization decision. The final
 * protected-response evidence contract will extend this private channel.
 */
const requestProbes = new WeakMap();

export function beginAdminRequestProbe(request) {
  if (!(request instanceof Request)) {
    throw new TypeError("Admin request probe requires the adapter Request");
  }
  const token = Symbol("admin-request-probe");
  requestProbes.set(request, {
    token,
    middlewareObserved: false,
  });
  return token;
}

export function markAdminMiddlewareObserved(request) {
  const probe = requestProbes.get(request);
  if (!probe) return false;
  probe.middlewareObserved = true;
  return true;
}

export function hasAdminMiddlewareObserved(request, token) {
  const probe = requestProbes.get(request);
  return Boolean(
    probe &&
    probe.token === token &&
    probe.middlewareObserved === true,
  );
}
