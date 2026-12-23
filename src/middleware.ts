import { env } from "cloudflare:workers";
import { defineMiddleware } from "astro:middleware";
import { requireAdminPermission } from "./lib/auth/require-admin.js";
import { createAdminRequestBoundary } from "./lib/auth/admin-route-boundary.js";
import { markAdminMiddlewareObserved } from "./lib/auth/admin-response-evidence.js";

const runtimeEnv = env as typeof env & {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUDIENCE?: string;
};

const adminRequestBoundary = createAdminRequestBoundary({
  env: runtimeEnv,
  requirePermission: requireAdminPermission,
});

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await adminRequestBoundary(context, next);

  // A no-op for ordinary requests. For the probe request, this updates the
  // private WeakMap entry created by the outer Worker. A successful outer
  // handshake therefore proves exact Request identity and module sharing.
  markAdminMiddlewareObserved(context.request);
  return response;
});
