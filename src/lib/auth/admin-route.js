const RESPONSE_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
});

const DASHBOARD_PERMISSION = "admin.dashboard.view";

function denied(status) {
  // Cloudflare Access supplies its assertion in a provider-specific request
  // header, not HTTP Authorization: Bearer. Do not advertise a misleading
  // Bearer challenge for an authentication mechanism this route does not use.
  return new Response(JSON.stringify({ error: "Access denied" }), {
    status,
    headers: RESPONSE_HEADERS,
  });
}

/**
 * Build the GET-only admin entry handler around the Worker environment and
 * server-side permission gate. Kept separate from the Astro adapter import
 * so the route contract can be exercised by Node's built-in test runner.
 *
 * @param {{
 *   env: {
 *     DB?: D1Database,
 *     ACCESS_TEAM_DOMAIN?: string,
 *     ACCESS_AUDIENCE?: string
 *   },
 *   requirePermission: (input: {
 *     request: Request,
 *     db: D1Database | undefined,
 *     accessConfig: { teamDomain?: string, audience?: string },
 *     permission: string
 *   }) => Promise<{ ok: true } | { ok: false, status: 401 | 403 | 503 }>
 * }} input
 * @returns {(context: { request: Request }) => Promise<Response>}
 */
export function createAdminGetHandler({ env, requirePermission }) {
  return async ({ request }) => {
    let result;
    try {
      result = await requirePermission({
        request,
        db: env.DB,
        accessConfig: {
          teamDomain: env.ACCESS_TEAM_DOMAIN,
          audience: env.ACCESS_AUDIENCE,
        },
        permission: DASHBOARD_PERMISSION,
      });
    } catch {
      return denied(503);
    }

    if (!result?.ok) {
      return denied(
        result?.status === 401 || result?.status === 403 || result?.status === 503
          ? result.status
          : 503,
      );
    }

    return new Response(
      JSON.stringify({
        workspace: "admin",
        status: "authenticated",
      }),
      { status: 200, headers: RESPONSE_HEADERS },
    );
  };
}
