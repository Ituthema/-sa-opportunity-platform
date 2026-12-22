import { isAdminRequestAuthorized } from "./admin-request-decision.js";

const RESPONSE_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
});

function denied(status, method) {
  return new Response(
    method === "HEAD" ? null : JSON.stringify({ error: "Access denied" }),
    { status, headers: RESPONSE_HEADERS },
  );
}

function authenticated(method) {
  return new Response(
    method === "HEAD"
      ? null
      : JSON.stringify({ workspace: "admin", status: "authenticated" }),
    { status: 200, headers: RESPONSE_HEADERS },
  );
}

/**
 * The central middleware is the only component that performs authentication
 * and D1 authorization. The handler requires the unforgeable request-local
 * decision marker and fails closed when it is absent.
 *
 * @returns {(context: { locals: object, request: Request }) => Promise<Response>}
 */
export function createAdminGetHandler() {
  return async ({ locals, request }) => {
    if (!isAdminRequestAuthorized(locals, "admin.dashboard.view")) {
      return denied(503, request?.method ?? "GET");
    }
    return authenticated("GET");
  };
}

/** HEAD has the same permission as GET and never returns a response body. */
export function createAdminHeadHandler() {
  return async ({ locals }) => {
    if (!isAdminRequestAuthorized(locals)) {
      return denied(503, "HEAD");
    }
    return authenticated("HEAD");
  };
}
