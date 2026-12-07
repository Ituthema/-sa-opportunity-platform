# Stage 4 — Secure Admin Foundation Plan

**Status: The isolated Cloudflare Access JWT verifier and local cryptographic tests are merged into `main` (PR #11). The protected, read-only `GET /admin` entry route and its D1-backed `admin.dashboard.view` permission check are also merged (PR #50), but have not been deployed or activated. The admin schema migration (`0002`) is merged and tested on local D1 only (PR #16). Account provisioning/management, editorial admin workflows, a Cloudflare Access application/policy, remote D1 migration, deployment and account configuration remain unimplemented or unconfigured. GitHub Actions is the standard validation environment; no interactive development workspace is required.**

Design artefacts: [Admin threat model](ADMIN_THREAT_MODEL.md) · [ADR-0001: Cloudflare Access JWT verification](adr/0001-cloudflare-access-admin-auth.md). The ADR is accepted for isolated implementation and local tests only; account configuration and deployment remain unapproved.

## 1. Objective

Build a private editorial workspace that only explicitly authorised people can access. Every sensitive page, read and write must be protected on the server. The public opportunity website must remain public and must not be accidentally placed behind an admin login.

The initial operating model is owner-led. Do not add public registration or applicant accounts. The platform must not collect applicant CVs, identity documents, bank details or application fees.

## 2. Non-negotiable constraints

- Preserve the R0.00 development budget. No paid identity provider, add-on, domain, subscription, API, service or usage upgrade without explicit approval.
- Do not deploy or configure Cloudflare Access in the account without separate explicit approval.
- Do not connect to or modify the existing remote D1 database in this stage. Use local-only migrations and test data.
- Do not put credentials, password hashes from real accounts, session secrets or private data in GitHub. The repository is public.
- Do not build custom cryptography, weaken password-hashing work factors, or introduce application-managed passwords unless a separate decision selects that fallback.
- Do not trust browser-only route guards, hidden links, client-supplied roles, arbitrary identity headers or an unverified email string.
- All authentication and authorisation decisions must be enforced server-side and fail closed.
- Preserve provider independence in the application's authorisation layer so a future identity provider can replace the initial one without rewriting editorial permissions.
- Continue to keep this project independent of `seta-careers-platform`.

## 3. Selected authentication approach — signed Cloudflare Access JWT

The repository owner approved an isolated implementation of signed Access JWT verification and local tests only. Because the production Worker declares Static Assets and Cloudflare documents that this router does not pass ctx.access to the user Worker, the application will independently verify the signed Cf-Access-Jwt-Assertion header using the maintained jose library and the team's published JWKS endpoint.

The application must not read Cf-Access-Authenticated-User-Email as proof of identity. That header is not signed and can be forged if a request bypasses Access.

### Required JWT checks

- Accept the signed assertion header only; do not use the unsigned email header as a fallback.
- Resolve signing keys from the team's /cdn-cgi/access/certs endpoint; do not hard-code public keys.
- Permit RS256 only.
- Verify signature, exact issuer, configured application audience, expiration and not-before time.
- Require a human identity with a stable sub, email claim and numeric expiry; reject service tokens for the initial human-admin workflow.
- Fail closed for missing configuration, missing token, invalid signature, wrong issuer/audience, expired token, not-yet-valid token and malformed identity claims.
- Return only minimum verified identity fields. Never expose token or cryptographic error details.
- Use remote JWKS caching and key refresh compatible with Cloudflare signing-key rotation.

### Application authorisation remains separate

A valid Access JWT proves a provider identity, not an application permission. The later admin implementation must map the verified issuer and stable subject to an explicitly provisioned, active local admin identity. It must then enforce the required role for each protected server-side operation. Email is a contact/display attribute and must not be the sole permanent identity key.

### Current implementation boundary

The signed-assertion verifier in `src/lib/auth/cloudflare-access-jwt.js` is now called by `src/lib/auth/require-admin.js`, which maps the verified issuer and subject to a local active admin account and checks the requested permission through D1. `src/lib/auth/admin-route.js` provides the fail-closed route handler, and `src/pages/admin/index.ts` wires it to the protected, read-only `GET /admin` route (PR #50). This is an entry response only: it does not provide account provisioning/management, admin mutations, editorial workflows, a complete login flow or a full administration interface. The route has not been deployed or activated, and no real Cloudflare Access application/policy or production header delivery has been verified. Do not describe it as production-ready authentication.

The helper uses the maintained jose library, pins its version in package.json, restricts algorithms to RS256 and uses a per-issuer remote JWKS resolver. Tests inject an ephemeral local JWKS generated at test time. No real Cloudflare key, account, user, token or secret is used.

## 4. Fallback option — application-managed authentication

Only evaluate this if Access is unavailable, unsuitable or introduces a cost or operational dependency that is not accepted.

A self-managed login system would require a maintained password-hashing library and a supported secure algorithm. OWASP currently recommends Argon2id with at least 19 MiB memory and two iterations (or another OWASP-accepted configuration); it explicitly rejects fast general-purpose hashes such as plain SHA-256 for password storage. See the [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

This fallback is not selected yet because Cloudflare Workers Free currently documents a 10 ms CPU limit per HTTP request. Cloudflare notes that authentication and server-side rendering workloads can commonly use 10–20 ms. This makes it unsafe to assume that a robust password hash plus the rest of the request will fit the Free limit. See [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

Rules for the fallback:
- Never reduce password-hash parameters merely to pass a performance test.
- Never substitute SHA-256, MD5 or another fast hash for a password KDF.
- Benchmark the actual maintained implementation and recommended security parameters on the actual target runtime before adoption.
- If a safe configuration cannot operate within the approved free-tier limits, stop and present architecture alternatives. Do not silently activate a paid plan or external service.
- Do not implement account recovery by emailing a plaintext password or revealing whether an account exists.

## 5. Identity, roles and permission model

Keep identity separate from application permissions.

Proposed local admin account fields:
- Stable internal admin ID.
- Identity-provider key and provider subject identifier.
- Provider-supplied email claim for display and administrative contact, where available; do not label it verified unless the selected provider claim contract proves verification.
- Active / disabled state.
- Role assignment.
- Created, updated and last-authorised timestamps.

Do not use an unverified request header or a browser-submitted email as the account identity. Prefer a stable provider subject plus issuer/provider identifier; confirm the actual identity claims available from the selected provider before defining the final schema.

Initial roles:
- **Owner:** full administrative control, including account management and all editorial actions.
- **Editor:** create and edit draft records, capture official source links and evidence metadata, and submit records for verification. Cannot approve or publish by default.
- **Reviewer:** verify facts against official sources, record verification events, make the separate editorial approval decision, and perform permitted publish/close/archive actions.
- A single-owner launch can use one owner account for all actions, but verification and editorial approval must still be recorded as separate events with actor and timestamp. Do not collapse the two decisions into one boolean.

Every protected action must check both authentication and the required role on the server. UI visibility is only a convenience and never a permission boundary.

## 6. Identity session and browser security

### Selected Access-managed outer session

The current direction is to let Cloudflare Access manage the outer login/session and to verify the signed `Cf-Access-Jwt-Assertion` on each protected application request. The isolated verifier is not yet connected to routes, and no Access application or policy has been configured. This is a design direction, not a working login flow.

Before real use, document and test the Access session duration, logout behaviour, emergency session revocation and policy removal/recovery procedure. Verify the signed assertion on every protected request and check the local administrator's active state and role on every request. Disabling a local account must deny subsequent protected requests; it does not itself invalidate the provider's Access session. Do not add a duplicate application session layer unless a separate design decision demonstrates a need.

### Application-managed fallback only if separately selected

If a later decision rejects Access and selects application-managed authentication, the implementation must include:
- High-entropy, unpredictable opaque session tokens.
- Only a cryptographic hash of the session token stored in the database.
- Server-side expiry, revocation and rotation.
- Secure, HttpOnly, SameSite cookies with appropriate path and HTTPS requirements.
- Session renewal and logout invalidation.
- Session fixation protection after authentication or privilege changes.
- A maintained password KDF with approved parameters, safe recovery and login abuse controls.

### Browser controls required for either approach

- CSRF protection for every state-changing browser request, with origin checks and a synchronizer token or equally robust design. Access authentication does not eliminate CSRF because the browser attaches authentication cookies automatically.
- No state-changing GET requests.
- Fail closed if the signed assertion or required configuration cannot be verified.
- Do not expose session tokens, password material, raw JWTs or security secrets in logs, URLs, HTML, client JavaScript or analytics.
- Set and test appropriate security headers and a restrictive Content Security Policy.
- Keep admin pages and responses out of public caches and search indexing.

## 7. Audit and security-event records

Create an append-only audit trail for security-relevant events. At minimum:
- Successful and failed authentication.
- Logout and session revocation where applicable.
- Admin account activation, deactivation and role changes.
- Opportunity create/edit actions.
- Source/evidence changes.
- Verification decision.
- Editorial approval/rejection.
- Publication, unpublication, closure and archival.
- Security configuration changes.

Each event should capture actor, action, target record, timestamp and a minimal redacted change summary. Never log passwords, raw session tokens, API keys, private evidence content or unnecessary personal data. Restrict audit reads to authorised roles. Document retention and privacy handling before real operations.

## 8. Authentication abuse, recovery and revocation

For the selected Access-managed approach:
- Verify the Access policy, explicitly allowed identities, session duration and emergency revocation procedure before real use.
- Document how the owner regains access if the Access policy or identity-provider connection is misconfigured, without weakening the gate or silently adding a password backdoor.
- Document provider-session logout/revocation separately from local admin deactivation. A disabled local account is denied by application authorisation; provider-session revocation is handled through Access.
- Record security events without retaining unnecessary IP or device data.

Only if application-managed login is separately selected, add rate limiting, generic failure responses, safe recovery and anti-abuse controls for its login/recovery endpoints. Never place reset tokens in logs or public repository files.

## 9. Implementation sequence

### 4A — Security documentation and design reconciliation
- [x] Align the threat model trust boundary with signed Access JWT verification for the Static Assets Worker model; explicitly reject `ctx.access` as the production contract and reject the unsigned email header.
- [x] Distinguish provider identity verification from local active-account mapping and role authorisation.
- [x] Clarify that Access manages the intended outer session; application-managed passwords/sessions remain an unselected fallback.
- [x] Retain CSRF, audit, cache, indexing, revocation and human-approval requirements for later implementation.
- [x] Preserve all deployment, Access account configuration, remote D1 and paid-service approval gates.

### 4.1 — Threat model and design decisions
- [x] Draft the initial assets, trust boundaries, threats and abuse cases in [ADMIN_THREAT_MODEL.md](ADMIN_THREAT_MODEL.md).
- [x] Propose public and admin route boundaries, including the admin API namespace; final route inventory remains a pre-implementation task.
- [ ] Confirm the intended initial owner identity and future editor model without committing personal secrets.
- [x] Compare Cloudflare Access with application-managed authentication and third-party identity; see [ADR-0001](adr/0001-cloudflare-access-admin-auth.md).
- [x] Record an Architecture Decision Record. It is accepted for isolated implementation and local tests only, not account configuration or deployment.

### 4.2 — Free-tier and runtime feasibility
- [x] Recheck published Workers Free CPU/request limits and current Cloudflare Access/Workers integration documentation on 2026-11-16; Access references are recorded in ADR-0001 and the Workers limits reference is in section 4.
- [ ] Verify Access Free eligibility, identity-provider availability and account-specific billing requirements in the actual account without enabling it.
- [ ] Test the Astro adapter's local identity-context integration using Wrangler's local Access simulation and mocked identity only. (Evidence: PR #9; see ADR-0001. Owner to confirm.)
- [ ] Do not implement the password fallback unless Access is unsuitable; if considered, benchmark a maintained OWASP-recommended password KDF. Never lower security parameters to fit a CPU limit.
- [x] No deployment, Access application configuration or new Cloudflare resource was created for this research.

### 4.3 — Schema and provider boundary
- [ ] Design portable local migrations for admin identities, role assignments, sessions if needed, and audit events.
- [ ] Keep provider identity mapping behind a small authentication adapter.
- [ ] Keep authorisation decisions in provider-neutral application code.
- [ ] Add indexes, foreign keys, constraints and documented retention rules.
- [ ] Use only local D1 in tests; do not connect to the existing remote database.

### 4.4 — Server-side authentication and authorisation
- [ ] Implement one authentication gate for every admin page and API route.
- [ ] Implement role/permission checks at each protected server action.
- [ ] Ensure inactive or unmapped identities are denied.
- [ ] Implement secure logout/revocation behaviour appropriate to the selected provider.
- [ ] Add CSRF protections for all state-changing actions.
- [ ] Keep public opportunity reads unaffected and restricted to published records.

### 4.5 — Security tests and review
- [ ] Test unauthenticated access to every admin route and API.
- [ ] Test authenticated but inactive/unmapped identities.
- [ ] Test each role against allowed and denied actions.
- [ ] Test direct API calls, forged identity headers, CSRF attempts, session expiry/revocation and logout.
- [ ] Test audit-event completeness and secret redaction.
- [ ] Test that public routes remain public and do not expose draft or private admin data.
- [ ] Run CI, dependency review and a documented security checklist.

### 4.6 — Acceptance and later deployment gate
- [ ] Obtain human review of the authentication design and implementation.
- [ ] Verify all Stage 4 tests and CI checks pass.
- [ ] Confirm the free-tier and billing position again.
- [ ] Document recovery, revocation, backups and incident response.
- [ ] Keep production credentials and real editorial records out until the security gate passes.
- [ ] Request separate approval before any non-production or production deployment, Access account configuration, remote D1 migration or paid-service activation.

## 10. Stage 4 acceptance criteria

Stage 4 is not complete until:
1. Every admin route and API endpoint is server-side protected.
2. Only an explicitly mapped, active identity can access the admin workspace.
3. Role permissions are enforced on every sensitive action.
4. CSRF protection, session/revocation behaviour and abuse controls are tested for the selected authentication method.
5. Audit events record security and editorial actions without exposing secrets.
6. Public routes remain public and never expose drafts or admin data.
7. Automated tests cover both allowed and denied paths.
8. CI passes and a security review is recorded.
9. No paid service, remote database operation, deployment or unapproved resource was used.

**Stage 4 completion does not automatically authorise production launch.** Public deployment, remote D1 connectivity, real credentials, real editorial records and the later editorial workflow remain separate approval gates.

## 11. Current decision and production gate

The selected application-side approach is independent verification of the signed Access JWT, not reliance on ctx.access. PR #9 established that Wrangler's local Access simulation supplies ctx.access even with Static Assets configured; that does not reproduce the documented production limitation.

The local verifier tests use ephemeral RSA keys and an injected local JWKS. They do not contact Cloudflare, use a real Access account, verify a real Cloudflare token or prove deployed header delivery. The helper is not connected to any route and grants no admin permissions.

No interactive development workspace is required for validation. GitHub Actions installs dependencies and runs `npm run validate` on hosted runners; that workflow is the repeatable acceptance evidence. Its D1 migration path is local and disposable only. GitHub Actions passed dependency installation and `npm run validate` on `main` ([run](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46182713718)).

A real deployed Static Assets Worker must still be tested with a real Access application and valid/invalid JWTs before relying on this authentication mechanism. That staging test requires separate explicit approval. No deployment, Access account configuration, remote D1 operation or paid-service activation is authorised by the current decision.