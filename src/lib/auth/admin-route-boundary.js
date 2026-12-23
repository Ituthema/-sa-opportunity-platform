import { ADMIN_ROUTE_POLICIES } from "./admin-route-registry.js";
import { markAdminRequestAuthorized } from "./admin-request-decision.js";
import { recordAdminResponseEvidence } from "./admin-response-evidence.js";
import {
  canonicalPathCandidates,
  isProtectedAdminPath,
} from "./admin-path-classifier.js";

export { canonicalPathCandidates, isProtectedAdminPath } from "./admin-path-classifier.js";

const SECURITY_HEADERS = Object.freeze({
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-admin-route-guard": "enforced",
});

const RESPONSE_HEADERS = Object.freeze({
  ...SECURITY_HEADERS,
  "content-type": "application/json; charset=utf-8",
});

function response(status, message, method, extraHeaders = {}) {
  const headers = new Headers(RESPONSE_HEADERS);
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  return new Response(
    method === "HEAD" ? null : JSON.stringify({ error: message }),
    { status, headers },
  );
}

function withSecurityHeaders(result, method) {
  const headers = new Headers(result.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  if (method === "HEAD") {
    headers.delete("content-length");
    return new Response(null, {
      status: result.status,
      statusText: result.statusText,
      headers,
    });
  }
  return new Response(result.body, {
    status: result.status,
    statusText: result.statusText,
    headers,
  });
}

function finish(context, result, outcome) {
  // The record is private and request-bound. It is present only when the
  // outer Worker admitted this exact Request to the Astro adapter.
  recordAdminResponseEvidence(context.request, outcome, result.status);
  return result;
}

function isProtectedRoutePattern(pattern) {
  return typeof pattern === "string" && (
    pattern === "/admin" ||
    pattern.startsWith("/admin/") ||
    pattern === "/api/admin" ||
    pattern.startsWith("/api/admin/")
  );
}

function resolveRegisteredPath(pathname, routePattern) {
  const canonical = canonicalPathCandidates(pathname);
  const pathRoute = canonical.find((candidate) =>
    ADMIN_ROUTE_POLICIES.some((policy) => policy.path === candidate),
  );

  if (routePattern && isProtectedRoutePattern(routePattern)) {
    // A catch-all or unrelated matched route must never receive an admin URL.
    if (pathRoute && routePattern !== pathRoute) return null;
    return routePattern;
  }

  // If a catch-all/public route matched an admin-looking URL, fail closed
  // rather than dispatching that handler.
  if (routePattern) return null;

  // No route pattern is available for unmatched requests. The exact known
  // route is still used to return a method denial without doing auth/D1 work.
  return pathRoute ?? null;
}

export function createAdminRequestBoundary({ env, requirePermission }) {
  if (typeof requirePermission !== "function") {
    throw new TypeError("Admin boundary requires an authorization function");
  }

  return async function adminRequestBoundary(context, next) {
    const canonicalPathname = context.url?.pathname ?? new URL(context.request.url).pathname;
    const rawPathname = new URL(context.request.url).pathname;
    const routePattern = context.routePattern;
    const method = String(context.request.method || "GET").toUpperCase();
    const protectedByPath =
      isProtectedAdminPath(canonicalPathname) || isProtectedAdminPath(rawPathname);
    const protectedByRoute = isProtectedRoutePattern(routePattern);

    if (!protectedByPath && !protectedByRoute) {
      return next();
    }

    const routePath = resolveRegisteredPath(canonicalPathname, routePattern);
    if (!routePath) {
      return finish(context, response(404, "Not found", method), "denied");
    }

    const pathPolicies = ADMIN_ROUTE_POLICIES.filter((policy) => policy.path === routePath);
    if (pathPolicies.length === 0) {
      return finish(context, response(404, "Not found", method), "denied");
    }

    if (!routePattern) {
      // A canonical URL alone is not proof that Astro matched the registered
      // route. Never authenticate or invoke D1 for an unmatched path.
      if (pathPolicies.some((candidate) => candidate.method === method)) {
        return finish(context, response(404, "Not found", method), "denied");
      }
      const allowed = [...new Set(pathPolicies.map((candidate) => candidate.method))].sort();
      return finish(
        context,
        response(405, "Method not allowed", method, { allow: allowed.join(", ") }),
        "denied",
      );
    }

    const policy = pathPolicies.find((candidate) => candidate.method === method);
    if (!policy) {
      const allowed = [...new Set(pathPolicies.map((candidate) => candidate.method))].sort();
      return finish(
        context,
        response(405, "Method not allowed", method, { allow: allowed.join(", ") }),
        "denied",
      );
    }

    let authorization;
    try {
      authorization = await requirePermission({
        request: context.request,
        db: env?.DB,
        accessConfig: {
          teamDomain: env?.ACCESS_TEAM_DOMAIN,
          audience: env?.ACCESS_AUDIENCE,
        },
        permission: policy.permission,
      });
    } catch {
      return finish(context, response(503, "Access denied", method), "denied");
    }

    if (!authorization?.ok) {
      const status = [401, 403, 503].includes(authorization?.status)
        ? authorization.status
        : 503;
      return finish(context, response(status, "Access denied", method), "denied");
    }

    try {
      markAdminRequestAuthorized(context.locals, policy);
    } catch {
      return finish(context, response(503, "Access denied", method), "denied");
    }

    try {
      const result = await next();
      if (!(result instanceof Response)) {
        return finish(context, response(503, "Access denied", method), "denied");
      }
      const finalResponse = withSecurityHeaders(result, method);
      return finish(context, finalResponse, "allowed");
    } catch {
      // Handler exceptions are denied outcomes even though authorization had
      // succeeded. The wrapper must not mistake this 503 for an allowed result.
      return finish(context, response(503, "Access denied", method), "denied");
    }
  };
}
