import { ADMIN_ROUTE_POLICIES } from "./admin-route-registry.js";
import { markAdminRequestAuthorized } from "./admin-request-decision.js";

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

function asciiDecodePercentEscapes(value) {
  // Decode ASCII escapes even when another malformed/non-UTF-8 escape makes
  // decodeURIComponent reject the whole pathname.
  return value.replace(/%([0-7][0-9a-f])/gi, (_match, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function decodePathLayers(pathname) {
  const candidates = new Set();
  let current = pathname;

  for (let depth = 0; depth < 8; depth += 1) {
    candidates.add(current);
    let decoded;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      decoded = asciiDecodePercentEscapes(current);
    }
    if (decoded === current) break;
    current = decoded;
  }

  candidates.add(current);
  return [...candidates];
}

function normalizePathCandidate(value) {
  const slashPath = value.replaceAll("\\", "/");
  const segments = [];

  for (const rawSegment of slashPath.split("/")) {
    // Semicolon path parameters must not turn an admin segment into a
    // superficially different public segment.
    const segment = rawSegment
      .split(";", 1)[0]
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/%(?![0-9a-f]{2})[^/]*$/i, "")
      .toLowerCase();
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return `/${segments.join("/")}`;
}

export function canonicalPathCandidates(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return [];
  return [...new Set(decodePathLayers(pathname).map(normalizePathCandidate))];
}

export function isProtectedAdminPath(pathname) {
  if (typeof pathname !== "string") return false;
  return canonicalPathCandidates(pathname).some((candidate) =>
    candidate === "/admin" ||
    candidate.startsWith("/admin/") ||
    candidate === "/api/admin" ||
    candidate.startsWith("/api/admin/"),
  );
}

function isProtectedRoutePattern(pattern) {
  return typeof pattern === "string" && (
    pattern === "/admin" ||
    pattern.startsWith("/admin/") ||
    pattern === "/api/admin" ||
    pattern.startsWith("/api/admin/")
  );
}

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
    if (!routePath) return response(404, "Not found", method);

    const pathPolicies = ADMIN_ROUTE_POLICIES.filter((policy) => policy.path === routePath);
    if (pathPolicies.length === 0) return response(404, "Not found", method);

    if (!routePattern) {
      // A canonical URL alone is not proof that Astro matched the registered
      // route. Never authenticate or invoke D1 for an unmatched path. Preserve
      // a method denial for a known route when the router exposes no pattern
      // for unsupported methods.
      if (pathPolicies.some((candidate) => candidate.method === method)) {
        return response(404, "Not found", method);
      }
      const allowed = [...new Set(pathPolicies.map((candidate) => candidate.method))].sort();
      return response(405, "Method not allowed", method, { allow: allowed.join(", ") });
    }

    const policy = pathPolicies.find((candidate) => candidate.method === method);
    if (!policy) {
      const allowed = [...new Set(pathPolicies.map((candidate) => candidate.method))].sort();
      return response(405, "Method not allowed", method, { allow: allowed.join(", ") });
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
      return response(503, "Access denied", method);
    }

    if (!authorization?.ok) {
      const status = [401, 403, 503].includes(authorization?.status)
        ? authorization.status
        : 503;
      return response(status, "Access denied", method);
    }

    try {
      markAdminRequestAuthorized(context.locals, policy);
    } catch {
      return response(503, "Access denied", method);
    }

    try {
      const result = await next();
      if (!(result instanceof Response)) return response(503, "Access denied", method);
      return withSecurityHeaders(result, method);
    } catch {
      return response(503, "Access denied", method);
    }
  };
}
