# Stage 4B — First Owner Bootstrap Design

- Status: Historical design proposal. In sections 4–6, only the candidate guard, approval requests that have since been resolved, and route-retention alternative are superseded by ADR-0002 and the current decisions in section 7. The remaining historical preconditions are retained for context. This document remains documentation-only and does not constitute Project Owner acceptance of the revised endpoint specification.
- Date: 2026-11-29
- Branch: `stage-4b/first-owner-bootstrap-design`
- Depends on: accepted ADR-0001, the approved Stage 4B logical model, and migration `0002_admin_users_and_audit_events.sql`.
- **Historical-content notice:** Sections 4–6 below preserve the 2026-11-29 proposal for traceability. Their candidate guard, approval requests that have since been resolved, and route-retention alternative are superseded by ADR-0002 and section 7. The remaining historical preconditions are retained for context. Where they conflict, ADR-0002 and section 7 are authoritative. Design G was selected and implemented in migrations 0003/0004; the endpoint remains unimplemented and separately gated.
- This document does not authorise executable bootstrap code, a schema migration, Cloudflare Access configuration, secret creation, remote D1 access, or deployment.

## 1. Purpose

Define a controlled, one-time method for creating the first local platform Owner when no existing Owner is available to authorise the operation.

The bootstrap operation is a narrowly scoped exception to normal Owner-controlled provisioning. It must not become public registration, automatic first-login provisioning, a reusable administrator-creation endpoint, or an undocumented recovery backdoor.

The first Owner must be a real human whose identity is freshly verified through the selected identity provider. The application must store the exact verified issuer and subject, not an email-based identity guess.

## 2. Existing security boundaries

The repository currently has:

- An isolated verifier for the signed `Cf-Access-Jwt-Assertion` header. It validates the JWT but is not wired into application routes.
- A local `admin_users` table with a unique (`identity_issuer`, `identity_subject`) identity key, fixed roles, and disabled-by-default status.
- An `admin_audit_events` table with a restrictive actor foreign key and a paired nullable issuer/subject identity.
- No admin routes, bootstrap implementation, local Owner record, or application role enforcement.

A valid Access JWT proves an external identity only. It does not, by itself, grant application Owner permission.

## 3. Non-negotiable requirements

1. **Explicit operator initiation:** an authorised operator deliberately starts the one-time procedure. Visiting the admin site or logging in for the first time must never create an account.
2. **Fresh identity verification:** verify the signed Access JWT on the server at the moment of the bootstrap request. Require the configured exact issuer, audience, permitted algorithm, signature, expiry and required human identity claims.
3. **Exact identity binding:** compare the verified issuer and subject with an operator-configured one-time allowlist. Do not select the Owner by email, email domain alone, display name, or browser-submitted identity.
4. **No public exposure:** the bootstrap action must sit behind a narrowly scoped Access policy and server-side checks. No public sign-up page or unauthenticated bootstrap endpoint is permitted.
5. **One-time enforcement:** enforce completion in the database transaction, not only with a UI flag, in-memory variable, environment toggle, or client-side check. Concurrent requests must not create multiple first Owners.
6. **Atomic audit:** create the first Owner and the `admin.bootstrap_completed` audit event in one D1 transaction. If either insert fails, neither change may persist.
7. **Minimal data:** store only the verified issuer and subject, the provider-supplied email claim as profile metadata (not presumed verified), opaque admin ID, role/status and required audit metadata. Never store the JWT, Access cookie, bootstrap token, or raw request headers.
8. **Immediate shutdown:** after success, remove the temporary identity allowlist and disable the bootstrap capability. The database must still reject a second bootstrap if operator cleanup is delayed or missed.
9. **No identity in source control:** no real email, subject, issuer-specific user value, token, secret, or personal identity is to be committed to this public repository.
10. **No hidden recovery bypass:** recovery after bootstrap must use a separately approved and audited Owner recovery procedure, not reopen first-Owner creation.

## 4. Recommended design for evaluation

The preferred direction is a temporary, server-side bootstrap action protected by both Cloudflare Access and an exact one-time identity allowlist.

### 4.1 Request gate

The eventual implementation should require all of the following:

- The request reaches the intended admin Worker through the configured Cloudflare Access application and policy.
- The application independently verifies the signed `Cf-Access-Jwt-Assertion`; it does not trust `Cf-Access-Authenticated-User-Email` or any client-supplied identity/role field.
- The verified issuer and subject exactly match a temporary operator-configured bootstrap allowlist.
- A separate explicit bootstrap-enabled setting is present.
- The request uses a state-changing method (POST only), passes strict same-origin/CSRF checks, and has bounded, validated input.
- The database confirms that bootstrap has not already completed.

The allowlist values must be configured outside source control through an approved secret/configuration process. They must not be inferred from an email address or copied from an unverified browser field.

The operator should initiate the operation only after signing in through the actual protected application and confirming that the displayed identity corresponds to the intended human. The application must independently verify the JWT; the confirmation screen is not itself proof of identity.

### 4.2 Database one-time guard

**Historical proposal text, superseded:** the statement that no dedicated guard exists and the uniqueness rule below is only a candidate is no longer current. The Owner selected Design G on 2026-11-30; its success-scoped `admin.bootstrap_completed` marker and protections are implemented by migrations 0003/0004. The limited guarantee is one successful completion marker, not a universal sole-Owner invariant.

The migration proposal must confirm that:

- The guard is compatible with Cloudflare D1's SQLite version and migration behaviour.
- The guard remains effective under concurrent requests.
- The guard row/event cannot be removed through any application route.
- The owner row and completion event are written in the same transaction.
- A failed transaction leaves neither an Owner nor a completion marker.
- A successful bootstrap permanently prevents a second bootstrap through the application, even if the Owner is later disabled.

Do not rely only on `SELECT COUNT(*)` followed by an insert without a database-enforced invariant; two concurrent requests could otherwise race. Do not assume the current schema already provides this one-time guarantee.

The existing audit event can record:
- `action`: `admin.bootstrap_completed`
- `actor_admin_id`: the new Owner's ID, if the final audit semantics approve self-attribution for this event
- `actor_issuer` and `actor_subject`: the freshly verified provider identity
- `target_type`: `admin_user`
- `target_id`: the new Owner's ID
- `outcome`: `success`

The final implementation must settle the actor attribution rule explicitly. It must not invent a prior Owner as the actor. If the new Owner is recorded as the actor, the event must clearly identify that this was a bootstrap event rather than an action authorised by a pre-existing Owner.

### 4.3 Atomic operation

The eventual server-side operation should perform, as one D1 transaction:

1. Re-check the database-enforced bootstrap guard.
2. Re-check that no prior bootstrap-completion event exists.
3. Insert exactly one active Owner using the freshly verified issuer and subject plus the provider-supplied email claim as profile metadata (not presumed verified).
4. Insert exactly one `admin.bootstrap_completed` audit event with the agreed actor attribution.
5. Commit only if every step succeeds.

Any uniqueness conflict, audit failure, identity mismatch, invalid claim, or database error must fail closed and roll back the entire operation. The client response must not reveal unnecessary account-existence or internal database details.

The first Owner is the sole exception to the normal disabled-by-default account lifecycle. Subsequent administrators must be provisioned by an active Owner through a separate protected workflow and must start disabled.

### 4.4 Shutdown and evidence

Immediately after a successful bootstrap, the operator must:

- Remove the temporary issuer/subject allowlist configuration.
- Disable the bootstrap-enabled setting.
- Confirm a second attempt is rejected by the database guard.
- Confirm normal Owner authentication and role lookup work.
- Confirm the audit event exists and contains no token, cookie or secret.
- Record the completion in private operational notes, not in a public commit or issue containing personal identity data.

**Superseded route-retention proposal:** after successful bootstrap, disable the bootstrap setting and remove the temporary allowlist immediately. Remove the temporary route in a later reviewed change after normal Owner authentication and role lookup are verified, as required by ADR-0002 D-4. Do not retain the temporary route indefinitely, even if inert.

## 5. Alternatives considered

### A. Direct remote D1 SQL insertion

Not recommended as the default. It bypasses the application's JWT verification and request-level checks, makes it harder to prove that the inserted issuer/subject belongs to the intended freshly authenticated human, and can produce incomplete or incorrectly attributed audit history. A direct database procedure would require a separately documented identity-verification and atomic audit ceremony.

### B. Automatic first-login provisioning

Rejected. Any person who can pass the outer Access gate could become an application administrator unless additional controls are perfect. It violates manual provisioning and least privilege.

### C. Permanent public or reusable bootstrap endpoint

Rejected. A public endpoint, a route protected only by a hidden URL, or a route whose one-time nature depends only on a client-side flag is not acceptable.

### D. Hard-coded first Owner identity or SQL seed

Rejected. Real identity data must not be committed to a public repository or migration. A migration must remain environment-neutral and must not silently provision an administrator.

## 6. Preconditions before implementation

The following must be completed before any live bootstrap:

1. Confirm the selected Cloudflare Access plan and policy capabilities are available within the approved R0.00 budget. Do not activate a paid plan or add-on.
2. Complete a separately approved staging test of Access policy behaviour and the Static Assets Worker request path, including independent JWT verification.
3. Confirm the exact issuer, audience and human identity claims from a real test configuration without committing or retaining real tokens.
4. The Owner selected Design G on 2026-11-30 and approved the bootstrap audit actor semantics in ADR-0002 D-3; migrations 0003/0004 implement the marker protections. No additional approval of that already-selected mechanism is implied by this historical proposal.
5. Approve the temporary secret/configuration handling and operator shutdown checklist.
6. Complete local-only tests for success, wrong identity, missing/malformed JWT, wrong issuer/audience, expired JWT, missing configuration, repeated request, concurrent request, audit failure, rollback and disabled bootstrap.
7. Obtain explicit approval for any Cloudflare Access configuration, remote D1 migration, secret creation, or deployment. This design document grants none of those permissions.

## 7. Decision status and remaining Owner gates

The four decisions originally listed for Owner review have since been resolved by the Owner and are superseded by ADR-0002:

1. **Access-protected exact-identity bootstrap direction:** approved as the design direction in ADR-0002 D-1. This does not authorise Access configuration, secrets or deployment.
2. **Database one-time guard:** Design G was selected on 2026-11-30 and implemented through migrations 0003/0004. It protects one successful completion marker; it is not a universal sole-Owner database invariant.
3. **Audit actor attribution:** the newly created Owner is recorded as the actor of `admin.bootstrap_completed`, explicitly identified as a bootstrap exception and not as approval by a pre-existing Owner (ADR-0002 D-3).
4. **Route shutdown/removal:** after success, disable the bootstrap setting and remove the temporary allowlist immediately; remove the temporary route in a later reviewed change after normal Owner authentication and role lookup are verified (ADR-0002 D-4).

The D-6 and D-7 decisions are recorded; the following value and operational gates remain outstanding:

- **D-6 — token age (decision recorded 2026-12-01):** require numeric `iat`, reject values more than five seconds in the future consistent with `clockTolerance: 5`, and enforce a maximum token age. The maximum-age value remains unset pending verification against the actual Access session and re-authentication policy and separate Project Owner approval. The verifier does not yet implement the `iat` requirement or maximum age. An `iat` age limit measures token issuance age, not recent IdP login, because Access may renew an application token while the global session remains valid.
- **D-7 — Owner recovery (gate accepted 2026-12-01):** a separately approved, independently reviewed and audited recovery design and private runbook must exist before live bootstrap; recovery must never reopen first-Owner bootstrap. No recovery design or mechanism is selected, approved or authorised. `STAGE4B-OWNER-RECOVERY-DESIGN` remains Proposed / unassigned.
- Project Owner acceptance of the revised endpoint specification, Static Assets staging proof, measured Workers Free CPU margin and any required Access configuration approval remain separate gates.

## 8. Scope boundary

This proposal is documentation only. It does not:

- Create or activate an Owner.
- Add a bootstrap route, command, script, migration or database guard.
- Configure Cloudflare Access or create secrets.
- Contact or modify remote D1.
- Deploy any Worker or public application.
- Authorise paid services, billing changes, or production operations.

Implementation should be a separate branch and pull request after the Owner has reviewed and approved the design and the required free-tier/staging feasibility checks are complete.
