# ADR-0002: First-Owner Bootstrap Security and Lifecycle Decisions

- **Status:** Owner-approved design direction; implementation remains gated by successful local D1 tests and separate task review.
- **Decision date:** 2026-11-29
- **Task ID:** `STAGE4B-BOOTSTRAP-DECISIONS`
- **Decision authority:** Repository Owner
- **Recorded by:** ChatGPT, Lead Technical Coordinator
- **Reviewer:** Claude (independent review when available)
- **Verified base:** `main@a77b11724e3d343b1d463b975b44f1ea86ff18ed`
- **Related design:** `docs/STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md`
- **Related security review:** PR #21, merged into `main`
- **Related coordination reconciliation:** PR #22, merged into `main`

## 1. Context

The platform needs a narrowly controlled way to create its first local Owner when no existing Owner is available to authorise the operation. The existing Cloudflare Access JWT verifier is isolated and is not connected to an admin route. The current D1 migration creates the admin identity and audit tables, but it does not implement the bootstrap-completion guard, bootstrap endpoint, local identity mapping or server-side role enforcement.

The repository is public and the initial development budget is R0.00. Human approval remains mandatory. This ADR records the Owner's approval of the recommended bootstrap design direction; it does not authorise implementation, Cloudflare configuration, secret creation, a migration, remote D1 access or deployment.

## 2. Decisions

### D-1 — Temporary Access-protected bootstrap with exact identity allowlisting

**Approved direction.**

The bootstrap operation must be protected by both:

1. A narrowly scoped Cloudflare Access application/policy as the outer access gate; and
2. Independent server-side verification of the signed `Cf-Access-Jwt-Assertion` using the existing verifier contract.

The freshly verified issuer and subject must exactly match a temporary, operator-configured one-time allowlist. Email, email domain, display name, browser-submitted identity and unsigned Access headers must not be used as the allowlist identity key.

The operation must also require an explicit bootstrap-enabled configuration, POST-only state-changing handling, strict same-origin/CSRF protection, bounded input and fail-closed handling. The allowlist and enable setting must be configured outside source control through a separately approved configuration/secret process. No real identity, issuer-specific subject, email, token or secret may be committed to this public repository.

A valid Access JWT proves an external identity only. It does not grant a local Owner role; the application must still create and verify the corresponding local Owner record.

### D-2 — Database-enforced one-time completion guard

**Approved direction, conditional on successful local D1 compatibility and behaviour tests.**

Use the existing `admin_audit_events` table as the durable completion marker:

- Add a unique partial index that permits at most one row where `action = 'admin.bootstrap_completed'`.
- Add narrowly scoped database triggers that reject UPDATE and DELETE operations targeting that completion event.
- Write the new Owner row first and the completion audit event second in one D1 `batch()` transaction. The operation must not split the two inserts into separate Worker-to-D1 calls.
- Keep the database guard effective even if the first Owner is later disabled or the temporary bootstrap configuration is accidentally left enabled.

The unique index and triggers protect against ordinary application DML mistakes and concurrent duplicate attempts. They are not cryptographic immutability and do not protect against an operator who can alter the database schema. Do not describe them as protection against a privileged database operator.

The migration and implementation must confirm that the exact partial-index predicate, trigger syntax and D1 behaviour are supported by the local D1/SQLite runtime. A prior SELECT or environment flag alone is not an adequate one-time invariant.

**Required local-only verification before implementation acceptance:**

1. The migration applies cleanly to a fresh local D1 database.
2. A second `admin.bootstrap_completed` event insert fails.
3. UPDATE and DELETE attempts against the completion event fail.
4. If the audit insert fails, the Owner insert in the same D1 batch is rolled back.
5. Competing/concurrent bootstrap attempts result in exactly one successful Owner and one completion event.
6. A second attempt fails after the first Owner is disabled.
7. The tests use synthetic identities and local D1 only; no production data or remote D1 is accessed.

If any required test fails, stop and revise the design or implementation before proceeding. Do not weaken the invariant merely to make a test pass.

### D-3 — The new Owner is the bootstrap audit actor

**Approved direction.**

The newly created Owner is recorded as `actor_admin_id` for the `admin.bootstrap_completed` event. The event also records the exact freshly verified issuer and subject as the actor identity, with the new Owner as the target.

The event's action name and documentation must make clear that this is a bootstrap exception: it records the authenticated human who initiated the first-Owner creation, but it does **not** imply that a pre-existing Owner approved the operation. Do not invent a prior Owner, fabricate an approval event or use an ambiguous system actor when the initiating human identity has been verified.

The Owner insert must precede the audit insert within the same atomic D1 batch so the audit actor foreign key can reference the newly created Owner. If either insert fails, neither may persist.

### D-4 — Remove the temporary bootstrap route after successful first-Owner creation

**Approved direction.**

After the first Owner has been created and the operator has verified that normal Owner authentication and role lookup work, remove the temporary bootstrap route in a separate reviewed change. Also remove the temporary issuer/subject allowlist and disable the bootstrap-enabled setting immediately after success.

The permanent database completion guard must remain. Route removal must not weaken the database invariant or replace a separately approved Owner recovery process. Recovery after bootstrap must never reopen first-Owner creation.

The route-removal change must be reviewed independently. The route must not be retained indefinitely merely because it is expected to remain inert.

### D-5 — Cloudflare Access must remain within the R0.00 budget

**Approved constraint.**

Cloudflare Access may be used only if the required policy and identity-provider capabilities are available on the account's Free plan and within the expected administrator count. No paid plan, add-on, billing activation or upgrade is approved.

The actual Cloudflare dashboard must be checked before any configuration work. Public pricing or documentation is not proof of the account's current plan, eligibility or enabled features. If the required capability would incur a charge, stop and obtain a separate explicit Owner decision. Do not configure anything as part of this ADR.

## 3. Implementation and operational gates

These decisions settle the design direction only. They do not authorise implementation or live operations.

Before implementation is accepted:

- Create a separate, narrowly scoped implementation task with one named implementer and a different reviewer.
- Implement the migration/guard and local-only tests first; do not connect a bootstrap route until the guard passes.
- Confirm the existing verifier's identity-claim bounds are compatible with the database constraints; do not truncate or normalise issuer or subject.
- Verify the Owner insert and completion event are atomic.
- Test failure, concurrency, duplicate attempts and disabled-Owner scenarios.
- Review the actual diff, test evidence and CI independently.

The following remain separate explicit approval gates:

- Cloudflare Access application or policy configuration.
- Creation or modification of secrets and environment configuration.
- Any staging deployment or live identity-provider test.
- Any remote D1 migration or remote D1 data operation.
- Production deployment.
- Any paid service, billing activation, add-on or plan upgrade.

No such action is authorised by this ADR.

## 4. Scope and effect on the earlier design proposal

This ADR resolves the four Owner decisions listed in section 7 of `docs/STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md` and adds the R0.00 Access-plan constraint. Read the earlier design together with this ADR; where its section 7 labels these decisions as open, this ADR supersedes that open-decision status.

All other requirements and prohibitions in the earlier design remain in force, including explicit operator initiation, fresh server-side JWT verification, exact identity binding, minimal data retention, no automatic first-login provisioning, no hard-coded identity, no public/reusable endpoint and no hidden recovery bypass.

## 5. Work not performed

- No application code, route, migration or SQL trigger/index was created.
- No local or remote D1 database was modified.
- No Cloudflare Access application, policy, secret or account setting was configured.
- No staging or production deployment was performed.
- No billing or plan change was made.
- No real identity, token, email or production data was used.
- No local D1 tests were run as part of this documentation-only decision record.

## 6. Task handover and acceptance

**Task:** `STAGE4B-BOOTSTRAP-DECISIONS`  
**Implementer:** ChatGPT  
**Reviewer:** Claude (when available)  
**Scope:** This ADR only; no code, SQL, tests or infrastructure.  
**Dependencies:** Owner approval received; PR #21 security-readiness findings; merged PR #22 coordination baseline.  
**Acceptance criteria:**

1. All four Owner decisions are stated unambiguously.
2. The D1 guard is explicitly conditional on successful local D1 tests.
3. Actor attribution and route shutdown lifecycle are explicit.
4. The R0.00 / Free-plan constraint and separate approval gates are preserved.
5. No implementation or live-operation authority is implied.

The next technical task, after this ADR is independently reviewed and merged, should be a separate local-only bootstrap database guard and test implementation. Claude is the default implementation owner when available; ChatGPT should independently review the actual diff and test evidence. The admin application layer remains blocked until its separate authentication, identity mapping and server-side role-enforcement requirements are implemented and reviewed.
