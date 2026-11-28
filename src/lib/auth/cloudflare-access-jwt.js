import { createRemoteJWKSet, jwtVerify } from "jose";

const remoteKeySets = new Map();
const ACCESS_JWT_HEADER = "cf-access-jwt-assertion";

function normaliseTeamDomain(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.port !== "" ||
      !url.hostname.endsWith(".cloudflareaccess.com") ||
      url.hostname === "cloudflareaccess.com" ||
      url.username !== "" ||
      url.password !== "" ||
      url.pathname !== "/" ||
      url.search !== "" ||
      url.hash !== ""
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function getRemoteKeySet(issuer) {
  let keySet = remoteKeySets.get(issuer);
  if (!keySet) {
    keySet = createRemoteJWKSet(
      new URL("/cdn-cgi/access/certs", issuer),
      {
        timeoutDuration: 5_000,
        cooldownDuration: 30_000,
        cacheMaxAge: 10 * 60 * 1_000,
      },
    );
    remoteKeySets.set(issuer, keySet);
  }
  return keySet;
}

/**
 * Verifies a Cloudflare Access user JWT from the signed assertion header.
 * Authentication only: this does not grant a local admin account or role.
 *
 * options.keySet is an injection point for deterministic local tests. The
 * production default resolves signing keys from the team's Cloudflare JWKS.
 */
export async function verifyCloudflareAccessRequest(request, config, options = {}) {
  const issuer = normaliseTeamDomain(config?.teamDomain);
  const audience = typeof config?.audience === "string" ? config.audience.trim() : "";

  if (!issuer || audience === "") {
    return { ok: false, reason: "not-configured" };
  }

  const token = request.headers.get(ACCESS_JWT_HEADER);
  if (!token || token.length > 16_384) {
    return { ok: false, reason: "missing-or-invalid-token" };
  }

  try {
    const keySet = options.keySet ?? getRemoteKeySet(issuer);
    const { payload } = await jwtVerify(token, keySet, {
      issuer,
      audience,
      algorithms: ["RS256"],
      clockTolerance: 5,
    });

    // Service tokens are not human administrators in the initial workflow.
    if (
      typeof payload.sub !== "string" ||
      payload.sub.trim() === "" ||
      typeof payload.email !== "string" ||
      payload.email.trim() === "" ||
      payload.email.length > 254 ||
      typeof payload.exp !== "number"
    ) {
      return { ok: false, reason: "invalid-token" };
    }

    return {
      ok: true,
      identity: Object.freeze({
        issuer,
        subject: payload.sub,
        email: payload.email.trim().toLowerCase(),
        issuedAt: typeof payload.iat === "number" ? payload.iat : null,
        expiresAt: payload.exp,
      }),
    };
  } catch {
    // Never expose token, claim, key-fetch, or cryptographic details to callers.
    return { ok: false, reason: "invalid-token" };
  }
}
