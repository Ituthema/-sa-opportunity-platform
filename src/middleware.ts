import { env } from "cloudflare:workers";
import { requireAdminPermission } from "./lib/auth/require-admin.js";
import { createAdminRequestBoundary } from "./lib/auth/admin-route-boundary.js";

const runtimeEnv = env as typeof env & {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUDIENCE?: string;
};

export const onRequest = createAdminRequestBoundary({
  env: runtimeEnv,
  requirePermission: requireAdminPermission,
});
