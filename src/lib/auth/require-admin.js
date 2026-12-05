import { verifyCloudflareAccessRequest } from "./cloudflare-access-jwt.js";
import { authorizeAdminPermission } from "./admin-authorization.js";

/**
 * Authenticate a request and authorise one named local-admin permission.
 * This is an application boundary: callers supply the request-scoped D1
 * binding and non-secret Access configuration; browser-supplied roles are
 * never accepted.
 *
 * Failure reasons remain internal. Callers must return a generic response.
 *
 * @param {{
 *   request: Request,
 *   db: D1Database,
 *   accessConfig: { teamDomain?: string, audience?: string },
 *   permission: string,
 *   verify?: typeof verifyCloudflareAccessRequest
 * }} input
 * @returns {Promise<
 *   | { ok: true, admin: Readonly<{ id: string, role: string }> }
 *   | { ok: false, status: 401 | 403 | 503 }
 * >}
 */
export async function requireAdminPermission({
  request,
  db,
  accessConfig,
  permission,
  verify = verifyCloudflareAccessRequest,
}) {
  const authentication = await verify(request, accessConfig);

  if (!authentication.ok) {
    return {
      ok: false,
      status: authentication.reason === "not-configured" ? 503 : 401,
    };
  }

  if (!db || typeof db.prepare !== "function") {
    return { ok: false, status: 503 };
  }

  try {
    const authorization = await authorizeAdminPermission(
      db,
      {
        issuer: authentication.identity.issuer,
        subject: authentication.identity.subject,
      },
      permission,
    );

    if (!authorization.ok) {
      return {
        ok: false,
        status: authorization.reason === "unavailable" ? 503 : 403,
      };
    }

    return { ok: true, admin: authorization.admin };
  } catch {
    // Database/JWKS details must never escape through an HTTP response.
    return { ok: false, status: 503 };
  }
}
