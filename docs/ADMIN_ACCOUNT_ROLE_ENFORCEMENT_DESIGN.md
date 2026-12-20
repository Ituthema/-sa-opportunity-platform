# Admin Account Lifecycle and Permission Enforcement — Security Design

- **Task:** `ADMIN-ACCOUNT-AND-ROLE-ENFORCEMENT` ([Issue #76](https://github.com/Ituthema/-sa-opportunity-platform/issues/76))
- **Phase:** Design and route-control specification only.
- **Status:** Proposed design; not implementation-authorised.
- **Baseline:** `main@88e188912c1abfc7ceae63cd1a22b8c79a749cb6` (2026-12-20).
- **Implementation owner:** ChatGPT (design phase).
- **Independent reviewer:** Claude (read-only; exact-head review required).
- **Approval:** Project Owner authorised proceeding to the next development step in the project conversation on 2026-12-20. This is treated as authority to prepare this design proposal only, not authority to implement account mutations, bootstrap, recovery, infrastructure or live operations.

## 1. Executive design decision

Retain the existing Cloudflare Access JWT verification and exact local `(identity_issuer, identity_subject)` account mapping as the authentication boundary. Retain the fixed server-side Owner/Editor/Reviewer permission map. Extend protection from the currently implemented `GET /admin` entry route to a **default-deny admin route boundary**, then expose account lifecycle operations only through explicit Owner-authorised server-side commands.

No email, domain, display name, browser role, unsigned Access email header or client-supplied account identifier is an authority source. The verified issuer/subject pair identifies the external identity; the local D1 row supplies active status and role.

This design proposes:
1. a central admin-prefix guard for `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*`;
2. an explicit route-to-permission registry, enforced by a CI route-inventory test so new admin routes cannot silently omit a permission;
3. a small, fixed set of Owner-only account lifecycle operations (provision, activate, disable, role change, controlled identity reassignment);
4. atomic D1 writes for each state change and its audit event;
5. synthetic-identity and disposable local-D1 tests only.

The implementation mechanism for the central guard must be verified against the repository's Astro/Cloudflare adapter and route matching behaviour before coding. A middleware-only solution is not accepted unless tests prove it covers every relevant route and method, including encoded and nested path variants.

## 2. Verified baseline and existing controls

At baseline `88e188912c1abfc7ceae63cd1a22b8c79a749cb6`:

- The tracked application has one admin route: `src/pages/admin/index.ts`, exporting `GET` only.
- `src/lib/auth/cloudflare-access-jwt.js` verifies the signed Access assertion; `require-admin.js` composes verification with local authorisation.
- `admin-authorization.js` resolves the exact issuer/subject pair using bound SQL parameters, re-checks exact equality, requires `status === "active"`, rejects unknown roles and evaluates a fixed permission map.
- The existing permission map has 13 named permissions:
  - Owner: all 13.
  - Editor: dashboard view, draft create/edit, source management.
  - Reviewer: dashboard view, source management, verification, editorial approve/reject, publish/unpublish, close/archive.
- The local database schema has `admin_users` and `admin_audit_events`. Migrations 0003/0004 provide the Design G success-marker guarantee, not a sole-Owner invariant.
- Existing unit tests cover exact identity mapping, the role/permission matrix, unknown role/permission denial, disabled accounts, database failures and generic admin route responses.
- No admin account mutation endpoint or full editorial route is currently implemented.
- PR #90 identified the route-level opt-in risk: future nested admin routes are not automatically gated unless they explicitly invoke the permission gate.

This baseline is a repository-source finding. External Cloudflare Access application/policy state and production assertion delivery remain unverified under Issue #69.

## 3. Route boundary and default-deny policy

### 3.1 Protected path classes

| Path class | Default | Required decision |
|---|---|---|
| `/admin` and `/admin/*` | Deny unless a registered route handler authorises | Signed Access assertion, active local account, named permission |
| `/api/admin` and `/api/admin/*` | Deny unless a registered API handler authorises | Same gate plus operation-specific permission and mutation protections |
| Public pages and public opportunity reads | Public | Never inherit admin authentication requirements |
| Other `/api/*` | Explicit endpoint policy | No implicit access to admin data |

Path matching must be based on the URL pathname after the platform's documented URL parsing, with explicit tests for:
- exact prefix root and nested paths;
- trailing slash and repeated slash;
- percent-encoded separators and dot segments;
- case behaviour (do not silently lowercase paths unless the router itself does);
- query strings (must not affect route protection);
- every HTTP method, including unsupported methods and `OPTIONS`;
- static asset and framework-generated paths that may share prefixes.

### 3.2 Enforcement design

Use two complementary controls:

1. **Runtime default-deny boundary.** A central Astro middleware or equivalent Worker request dispatcher intercepts all admin-prefix requests before route handling. It must require a route registration declaring the exact permission and must deny unregistered admin paths. The existing route handler's permission gate can remain as defence in depth during transition, but avoid duplicate database lookups once the final interface is settled.
2. **Build-time route inventory.** A test enumerates the actual generated/source route manifest and compares every admin-prefix route and method with an explicit registry. A new route with no policy, a duplicate/conflicting policy, or a policy referring to an unknown permission fails CI.

The implementation must not rely on a manually maintained list alone if the actual Astro route manifest can be inspected. The test must fail closed when the manifest cannot be read or parsed. If the adapter's middleware lifecycle cannot reliably cover every route, use a generated route wrapper/dispatcher pattern and prove it with built-Worker smoke tests.

The guard must not block public routes. Unregistered admin paths may return 404 to avoid revealing route existence; registered routes return a generic 401/403/503 response according to the established safe response policy. Unsupported methods must not fall through to an unguarded handler.

### 3.3 Permission registry

The initial registry must be a code-owned immutable mapping from route + method to one existing permission string. No permission names are supplied by request data. The route handler must still authorise the exact action at the service boundary for sensitive mutations; route gating alone is insufficient.

Do not invent additional permissions silently. If the current 13-permission matrix cannot express a new operation, document the proposed permission and obtain approval before changing the matrix.

## 4. Account lifecycle

All lifecycle operations are Owner-only and require fresh Access JWT verification, exact local account resolution and `admin.accounts.manage`. They must be server-side actions; hiding controls in a UI is not authorisation.

| Operation | Proposed behaviour | Required safeguards |
|---|---|---|
| Provision account | Create a new local row in disabled state | Owner verifies exact issuer/subject and intended role; uniqueness enforced; never auto-provision on login |
| Activate | Change disabled to active | Confirm exact mapped identity and role; audit in same transaction |
| Disable | Change active to disabled | Immediate effect on next protected request; preserve row and history |
| Change role | Replace one valid fixed role with another | Explicit before/after role; no self-escalation; audit atomically |
| Update email metadata | Update display/contact metadata only | Must not alter identity mapping; do not claim provider email is verified without provider-contract evidence |
| Reassign issuer/subject | High-risk exceptional operation | Separate Owner confirmation, fresh verification of old and new identity, independent out-of-band verification, uniqueness check, atomic audit, preserve status/role unless separately authorised |

No public registration, invitation links, email-based matching, automatic first-login provisioning, custom roles, self-service privilege changes, hard deletion or app-managed sessions are proposed.

### 4.1 Self-modification and separation of duties

- An Owner must not change their own role or disable their own account through the ordinary account-management operation.
- Self-service email metadata updates may be allowed only if the verified issuer/subject remains unchanged and the operation is audited; otherwise defer.
- Identity reassignment is not a routine account update and must not be combined with a role or status change.
- A last-active-Owner safeguard is required for disable/role-change operations: deny an operation that would leave no active Owner. This is an application-level invariant and must be tested under concurrent requests. The current Design G marker does not enforce this invariant.
- The database's successful bootstrap marker does not prove that the current active Owner set has size one, or even that an active Owner remains. Do not conflate the marker with active-owner continuity.

The Owner-approved editorial separation-of-duties rule remains distinct from account lifecycle: an account must not approve its own draft where the workflow requires separation. The single-Owner exception remains unresolved and is not decided here.

## 5. Transaction and audit requirements

For each successful state-changing operation:
1. authenticate and resolve the actor from the verified Access assertion and current D1 row;
2. authorise `admin.accounts.manage`;
3. validate the target and requested transition server-side;
4. perform the conditional account update and insert an audit event in one D1 atomic batch/transaction;
5. verify affected-row and postcondition evidence;
6. return a generic safe result.

If the audit insert or any required statement fails, the account change must not commit. Use conditional updates and uniqueness constraints to avoid time-of-check/time-of-use gaps. A concurrency-safe last-Owner check needs a transaction strategy supported by D1; do not rely only on a prior SELECT followed by an independent UPDATE.

Minimum event catalogue (final names and fields require review):
- `admin.provisioned`
- `admin.activated`
- `admin.disabled`
- `admin.role_changed`
- `admin.email_metadata_changed`
- `admin.identity_reassigned`
- `admin.authorization.denied` (bounded and rate-conscious)

Audit records identify the verified actor and target, timestamp, request correlation ID where available, safe outcome and an allowlisted redacted change summary. Never include JWTs, cookies, raw headers, secrets, full evidence or unnecessary personal data. Do not claim cryptographic immutability: the audit table is application-append-only and privileged schema operators remain outside its guarantee.

No ordinary operation may update/delete audit rows or hard-delete admin accounts.

## 6. Failure and response policy

- Missing, malformed, expired or unverifiable Access assertion: deny before D1 access.
- Missing local account, disabled account, issuer/subject mismatch, unknown role or insufficient permission: deny.
- Missing D1 binding or database failure: fail closed with a generic service-unavailable response.
- Invalid transition, duplicate identity pair, malformed input or conflicting state: reject without partial writes.
- Never reveal whether a particular external identity has a local account to an unauthenticated caller.
- Do not log tokens, claims, database exception details or sensitive input. Use fixed safe markers and bounded request identifiers.
- Admin responses must be non-cacheable and noindex, with the existing security headers retained.
- Mutation endpoints require same-origin/CSRF protection, strict method allowlists, bounded request bodies, content-type validation and safe error handling.

## 7. Required tests

### Route protection
- Every actual admin route and method is registered with a known permission.
- An unregistered nested admin path is denied, not allowed through to a handler.
- Encoded, trailing-slash, repeated-slash and dot-segment cases cannot bypass the guard.
- Unsupported methods cannot reach mutation handlers.
- Public routes remain accessible without Access.
- Built-Worker smoke tests exercise the real generated Worker, not only unit mocks.
- Route inventory CI fails on a newly added unregistered admin route or unknown permission.

### Identity and permission
- Existing exact issuer/subject tests remain.
- Full Owner/Editor/Reviewer matrix remains exhaustive.
- No email/domain/display-name matching or client-supplied role grants authority.
- Disabled, unknown, malformed, missing and database-error cases deny.

### Account lifecycle and integrity
- Provision creates disabled only; duplicate issuer/subject is rejected.
- Activation, disable and role change require Owner and audit atomically.
- Editor/Reviewer direct API calls are denied.
- Self-disable/self-demotion is denied under the proposed rule.
- Last-active-Owner invariant is preserved under concurrent attempts.
- Audit failure rolls back the corresponding account change.
- Identity reassignment requires the exceptional control path and cannot be performed by changing email.
- Audit records cannot be changed/deleted through ordinary application paths.
- Tests use synthetic identities and disposable local D1 only.

## 8. Dependencies and explicit exclusions

| Dependency | Relationship |
|---|---|
| Issue #25 — bootstrap DB guard | Design G is only a one-success-marker invariant; preserve its unresolved acceptance and rowid correction status |
| Issue #26 — first-Owner endpoint | Remains blocked; this design does not authorise bootstrap implementation or execution |
| Issue #27 — bootstrap shutdown | Future lifecycle task; unchanged |
| Issue #32 — rowid correction | Remains separately tracked; do not duplicate or silently claim resolved |
| Issue #63 — Owner recovery design | Recovery is separate; no recovery or identity-rebinding shortcut is authorised here |
| Issue #69 — Cloudflare Access protection | External Access configuration and live assertion delivery remain unverified |
| Issue #75 — editorial workflow | Coordinate permission-to-action mapping; do not implement editorial mutations in this task |

Explicitly excluded: bootstrap endpoint or first-Owner creation; Owner recovery/rebinding execution; remote D1 reads/writes/migrations; Cloudflare Access changes; secrets; live identity/provider tests; staging/production deployment; billing/paid services; production data operations.

## 9. Decisions requiring independent review and Owner acceptance

The following are proposals, not silently adopted project decisions:
1. Runtime default-deny middleware/dispatcher plus CI route-inventory enforcement.
2. Last-active-Owner protection and whether any emergency exception exists (default: no exception in the application).
3. Exact account-provisioning input contract and how the Owner independently confirms issuer/subject.
4. Whether self-service email metadata changes are allowed.
5. Exact identity-reassignment process, if any; default: no in-app reassignment until separately designed and approved.
6. Audit event names, redaction schema and retention policy consistency with Issue #72.
7. D1 transaction/batch semantics and concurrency proof for last-Owner preservation.
8. Whether the current 13-permission matrix needs any additions for the actual routes planned under Issue #75.

No implementation begins from this design document alone. After Claude's exact-head review, the Project Owner must explicitly accept the design and separately authorise a bounded implementation phase.