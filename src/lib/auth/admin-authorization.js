/**
 * Local administrator identity mapping and permission checks.
 *
 * Cloudflare Access JWT verification establishes an external identity only.
 * This module maps that verified issuer/subject pair to an active local
 * administrator and applies the Owner-approved fixed role matrix.
 *
 * This module deliberately does not implement routes, provisioning, bootstrap,
 * session management, audit writes, or Cloudflare configuration.
 */

const ROLE_PERMISSIONS = Object.freeze({
  owner: Object.freeze([
    "admin.dashboard.view",
    "admin.accounts.manage",
    "admin.security.manage",
    "opportunity.draft.create",
    "opportunity.draft.edit",
    "opportunity.source.manage",
    "opportunity.verification.record",
    "opportunity.review.approve",
    "opportunity.review.reject",
    "opportunity.publish",
    "opportunity.unpublish",
    "opportunity.close",
    "opportunity.archive",
  ]),
  editor: Object.freeze([
    "admin.dashboard.view",
    "opportunity.draft.create",
    "opportunity.draft.edit",
    "opportunity.source.manage",
  ]),
  reviewer: Object.freeze([
    "admin.dashboard.view",
    "opportunity.source.manage",
    "opportunity.verification.record",
    "opportunity.review.approve",
    "opportunity.review.reject",
    "opportunity.publish",
    "opportunity.unpublish",
    "opportunity.close",
    "opportunity.archive",
  ]),
});

export const ADMIN_PERMISSION_NAMES = Object.freeze([...new Set(Object.values(ROLE_PERMISSIONS).flat())].sort());

const VALID_ROLES = new Set(Object.keys(ROLE_PERMISSIONS));

/**
 * Resolve a previously verified external identity to an active local admin.
 * Email is intentionally not used as an identity key.
 *
 * @param {D1Database} db
 * @param {{ issuer: string, subject: string }} identity
 * @returns {Promise<
 *   | { ok: true, admin: Readonly<{ id: string, role: string }> }
 *   | { ok: false, reason: "invalid-identity" | "unavailable" | "not-mapped" | "disabled" | "invalid-role" }
 * >}
 */
export async function resolveAdminAccount(db, identity) {
  if (
    typeof identity?.issuer !== "string" ||
    identity.issuer.trim().length === 0 ||
    typeof identity?.subject !== "string" ||
    identity.subject.trim().length === 0
  ) {
    return { ok: false, reason: "invalid-identity" };
  }

  if (!db || typeof db.prepare !== "function") {
    return { ok: false, reason: "unavailable" };
  }

  const account = await db
    .prepare(
      `SELECT id, identity_issuer, identity_subject, role, status
         FROM admin_users
        WHERE identity_issuer = ?1
          AND identity_subject = ?2
        LIMIT 1`,
    )
    .bind(identity.issuer, identity.subject)
    .first();

  if (
    !account ||
    account.identity_issuer !== identity.issuer ||
    account.identity_subject !== identity.subject
  ) {
    return { ok: false, reason: "not-mapped" };
  }

  if (account.status !== "active") {
    return { ok: false, reason: "disabled" };
  }

  if (!VALID_ROLES.has(account.role)) {
    return { ok: false, reason: "invalid-role" };
  }

  if (typeof account.id !== "string" || account.id.length === 0) {
    return { ok: false, reason: "not-mapped" };
  }

  return {
    ok: true,
    admin: Object.freeze({ id: account.id, role: account.role }),
  };
}

/**
 * Check a fixed permission without trusting client-supplied roles.
 *
 * @param {string} role
 * @param {string} permission
 */
function hasAdminPermission(role, permission) {
  if (typeof role !== "string" || typeof permission !== "string") {
    return false;
  }

  const permissions = ROLE_PERMISSIONS[role];
  return Array.isArray(permissions) && permissions.includes(permission);
}

/**
 * Resolve the account and authorise one named server-side permission.
 * Unknown roles and permissions always fail closed.
 *
 * `reason` is for internal use only. Routes must never pass it to a client;
 * return the same generic denial for every `ok: false` result.
 * Database query failures reject. Callers must catch them and deny.
 *
 * @param {D1Database} db
 * @param {{ issuer: string, subject: string }} identity
 * @param {string} permission
 * @returns {Promise<
 *   | { ok: true, admin: Readonly<{ id: string, role: string }> }
 *   | { ok: false, reason: "invalid-identity" | "unavailable" | "not-mapped" | "disabled" | "invalid-role" | "forbidden" }
 * >}
 */
export async function authorizeAdminPermission(db, identity, permission) {
  const resolved = await resolveAdminAccount(db, identity);
  if (!resolved.ok) return resolved;

  if (!hasAdminPermission(resolved.admin.role, permission)) {
    return { ok: false, reason: "forbidden" };
  }

  return resolved;
}
