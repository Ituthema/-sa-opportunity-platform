/**
 * Closed route-to-permission registry for protected admin routes.
 *
 * Keep this list explicit. Every route/method tuple is validated against the
 * Astro route inventory during CI. HEAD deliberately shares GET's permission.
 */
export const ADMIN_ROUTE_POLICIES = Object.freeze([
  Object.freeze({
    kind: "permission",
    path: "/admin",
    method: "GET",
    permission: "admin.dashboard.view",
  }),
  Object.freeze({
    kind: "permission",
    path: "/admin",
    method: "HEAD",
    permission: "admin.dashboard.view",
  }),
]);

/** Exact application routes intentionally available without admin identity. */
export const PUBLIC_ROUTE_ALLOWLIST = Object.freeze([
  "/",
  "/health",
]);

/**
 * Framework-owned routes are listed only when the generated inventory
 * contains them. The generic server-islands transport route is classified as
 * framework-internal; the build checker separately rejects server:defer,
 * Astro Actions and rewrites anywhere in the admin route dependency graph.
 */
export const PUBLIC_INTERNAL_ROUTE_ALLOWLIST = Object.freeze([
  "/_image",
  "/404",
  "/_server-islands/[name]",
]);
