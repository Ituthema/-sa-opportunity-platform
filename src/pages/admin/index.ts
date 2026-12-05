import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { createAdminGetHandler } from "../../lib/auth/admin-route.js";
import { requireAdminPermission } from "../../lib/auth/require-admin.js";

export const prerender = false;

const runtimeEnv = env as typeof env & {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUDIENCE?: string;
};

export const GET: APIRoute = createAdminGetHandler({
  env: runtimeEnv,
  requirePermission: requireAdminPermission,
});
