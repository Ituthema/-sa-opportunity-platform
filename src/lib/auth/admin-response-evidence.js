/**
 * Private request-bound evidence shared by the outer Worker and Astro
 * middleware. The WeakMap is deliberately not exposed.
 *
 * The probe token proves exact Request identity and shared module-instance
 * behaviour in the built Worker. Middleware then records the final response
 * outcome and status against that same request.
 */
const requestEvidence = new WeakMap();

export function beginAdminRequestProbe(request) {
  if (!(request instanceof Request)) {
    throw new TypeError("Admin request probe requires the adapter Request");
  }
  const token = Symbol("admin-request-probe");
  requestEvidence.set(request, {
    token,
    middlewareObserved: false,
    response: null,
  });
  return token;
}

/**
 * Record the final protected response immediately before middleware returns.
 * This is a no-op for requests that were not admitted by the outer probe.
 */
export function recordAdminResponseEvidence(request, outcome, status) {
  const record = requestEvidence.get(request);
  if (!record) return false;
  if (
    (outcome !== "allowed" && outcome !== "denied") ||
    !Number.isInteger(status) ||
    status < 100 ||
    status > 599
  ) {
    return false;
  }

  record.middlewareObserved = true;
  record.response = Object.freeze({ outcome, status });
  return true;
}

export function getAdminResponseEvidence(request, token) {
  const record = requestEvidence.get(request);
  if (!record || record.token !== token || record.middlewareObserved !== true) {
    return null;
  }
  if (!record.response) return null;
  return record.response;
}
