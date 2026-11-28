# ADR-0001: Cloudflare Access JWT verification for admin authentication

- Status: Accepted for isolated implementation and local tests only; account configuration and deployment remain unapproved
- Date: 2026-11-28
- Stage: 4 — Secure admin foundation

## Context

The platform uses Astro with the Cloudflare Workers adapter and declares Static Assets in wrangler.jsonc. PR #9 confirmed that Wrangler's local Access simulation supplies ctx.access with Static Assets configured, but Cloudflare documents that the production Static Assets router does not pass ctx.access to the user Worker. Local ctx.access availability therefore cannot establish the production authentication contract.

The repository is public, the initial budget is R0.00, and no admin routes, identity schema, roles, Access application or deployment exist. The repository owner approved isolated implementation and local tests only. Deployment, Access account configuration, remote D1 and paid services require separate approval.

## Decision

Use Cloudflare Access as the proposed outer identity gate and independently verify the signed Cf-Access-Jwt-Assertion header inside the application using the maintained jose library and Cloudflare's published JWKS endpoint.

Do not use ctx.access as the application authentication dependency for the Static Assets production configuration. Do not trust the unsigned Cf-Access-Authenticated-User-Email header.

## Verification contract

- Read the signed Cf-Access-Jwt-Assertion request header only.
- Resolve signing keys from the configured team's /cdn-cgi/access/certs endpoint; never hard-code signing keys.
- Permit RS256 only.
- Verify signature, exact issuer, application audience, expiry and not-before time.
- Require a non-empty stable sub, a human email claim and numeric expiry. Reject service tokens for the initial human-admin workflow.
- Fail closed on missing or invalid configuration, missing token, invalid signature, wrong issuer/audience, expired or not-yet-valid token, and malformed identity claims.
- Cache remote JWKS per issuer and use the library's key-refresh behaviour for signing-key rotation.
- Return only minimal verified identity fields. Never expose token, claim or cryptographic failure details.

A successful verification authenticates a provider identity only. It does not grant an application role or establish that the identity is an active admin. A later provider-neutral authorisation layer must map issuer plus stable subject to a locally provisioned active account and check the required role on every protected server operation. Email is metadata, not the sole permanent identity key.

## Isolated implementation boundary

The isolated branch adds:
- src/lib/auth/cloudflare-access-jwt.js: request-token extraction and JWT verification helper.
- tests/cloudflare-access-jwt.test.js: local tests using ephemeral RSA keys and an injected local JWKS.
- An exact jose dependency version in package.json.
- Updated Stage 4 documentation.

The helper is not wired into Astro routes and does not create sessions, admin identities, roles, migrations, audit events, CSRF controls or a complete admin authentication flow. Tests use no real Cloudflare account, token, key, user, network JWKS request or deployment.

## Consequences

Positive:
- Application verification does not depend on ctx.access.
- Signature and standard JWT claim verification are delegated to a maintained JOSE implementation.
- Cloudflare signing-key rotation is handled through remote JWKS resolution rather than a hard-coded key.
- Local tests can prove signature and claim validation using ephemeral keys without Cloudflare credentials.

Limitations:
- Local tests cannot prove that a deployed Worker receives the assertion header or can retrieve the JWKS endpoint.
- The actual Access team domain, application audience, policy and account eligibility are not configured or verified.
- The helper alone does not protect any route and does not implement local admin authorisation.
- Production behaviour remains untested until a separately approved staging deployment.

## Validation and approval gates

- [ ] Run npm install in the project Codespace.
- [ ] Run npm test and resolve any local failures.
- [ ] Run npm run check and the full local-only npm run validate.
- [ ] Review the resolved dependency and CI result before merge.
- [ ] Complete code/security review before merge.
- [ ] Obtain separate explicit approval before Access account configuration or staging deployment.
- [ ] On an approved staging deployment, verify real header presence, JWKS retrieval, valid/invalid tokens, audience and issuer enforcement, expiry, key rotation and direct-origin bypass behaviour.
- [ ] Obtain separate approval before production deployment, remote D1 use or paid-service activation.

## References

- Cloudflare JWT validation: https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- Cloudflare Workers Access and Static Assets runtime limitations: https://developers.cloudflare.com/workers/configuration/cloudflare-access/
- jose package: https://www.npmjs.com/package/jose
