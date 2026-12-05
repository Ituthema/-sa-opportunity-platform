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
 *   db: D1Database | undefined,
 *   accessConfig: { teamDomain?: string, audience?: string },
 *   permission: string,
 *   verify?: typeof verifyCloudflareAccessRequest
 * }} input
 * @returns {Promise<
 *   | { ok: true }
 *   | { ok: false, status: 401 | 403 | 503 }
 * >}
 */
export async function requireAdminPermission({
  request,
  db,
  accessConfig,
  permission,
  // Test-only dependency seam. Never select this function from request data.
  verify = verifyCloudflareAccessRequest,
}) {
  try {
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

    // The route needs only an allow/deny decision. Keep internal admin
    // identifiers and role names out of the request-gate result.
    return { ok: true };
  } catch {
    // Fixed marker only: never log tokens, claims, database errors or secrets.
    console.error("[admin-gate] unavailable");
    return { ok: false, status: 503 };
  }
}
