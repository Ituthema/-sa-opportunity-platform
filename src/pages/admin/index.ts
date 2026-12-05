import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { requireAdminPermission } from "../../lib/auth/require-admin.js";

export const prerender = false;

const runtimeEnv = env as typeof env & {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUDIENCE?: string;
};

const responseHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "referrer-policy": "no-referrer",
};

function denied(status: number) {
  return new Response(JSON.stringify({ error: "Access denied" }), {
    status,
    headers: responseHeaders,
  });
}

/**
 * Read-only first admin workspace endpoint.
 * Access configuration is supplied as non-secret Worker environment values:
 * ACCESS_TEAM_DOMAIN and ACCESS_AUDIENCE. Missing configuration fails closed.
 */
export const GET: APIRoute = async ({ request }) => {
  const result = await requireAdminPermission({
    request,
    db: runtimeEnv.DB,
    accessConfig: {
      teamDomain: runtimeEnv.ACCESS_TEAM_DOMAIN,
      audience: runtimeEnv.ACCESS_AUDIENCE,
    },
    permission: "admin.dashboard.view",
  });

  if (!result.ok) return denied(result.status);

  return new Response(
    JSON.stringify({
      workspace: "admin",
      status: "authenticated",
      administrator: result.admin,
    }),
    { status: 200, headers: responseHeaders },
  );
};
