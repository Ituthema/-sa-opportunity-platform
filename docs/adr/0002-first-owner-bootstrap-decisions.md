# ADR-0002: First-Owner Bootstrap Security and Lifecycle Decisions

- **Status:** Owner-selected hardened Option E direction; implementation remains blocked pending amended local D1 proof and independent review.
- **Decision date:** 2026-11-29
- **Task ID:** `STAGE4B-OPTION-E-ADR-RECONCILIATION`
- **Decision authority:** Repository Owner
- **Recorded by:** ChatGPT, Lead Technical Coordinator
- **Reviewer:** Claude (independent review required before merge)
- **Verified base:** `main@118338f2e17bcecddab028f7783fb652de6645e6`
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

### D-2 — Separate, permanent one-time bootstrap guard

**Owner-selected direction: Option E, with completion-event hardening required.** On 2026-11-29, the Repository Owner selected the separate singleton guard-table approach from the PR #24 alternatives. This supersedes the audit-table-only guard mechanism previously recorded in this decision. The selection is an architectural decision, not evidence that the amended SQL has passed local D1 tests.

The implementation design must include all of the following:

1. **Separate guard table.** Add an `admin_bootstrap` table with a singleton key constrained to the single permitted value and a non-null foreign key to the first Owner in `admin_users`. The row is the durable completion marker and must not be deleted or updated through ordinary DML.
2. **Insert-only-once enforcement.** Database triggers must reject a second guard-row insertion, any UPDATE of the guard row and any DELETE of the guard row. The design must explicitly test `INSERT OR REPLACE`; do not assume a DELETE trigger alone handles SQLite REPLACE conflict processing.
3. **Atomic bootstrap batch.** Insert the new Owner, the singleton guard row and the successful completion audit event in one D1 `batch()`, in foreign-key-safe order. Any failed statement must roll back all three. No read-then-write pre-check or environment flag is the invariant.
4. **Completion event integrity.** Retain a success-scoped unique index for `admin.bootstrap_completed`. A database trigger must reject a completion-event insert unless it is a successful event whose actor and target identify the Owner recorded in the singleton guard row. A standalone or second completion-event insert must fail.
5. **Completion event immutability.** Database triggers must reject UPDATE and DELETE of the `admin.bootstrap_completed` event. A `BEFORE INSERT` guard must also reject a new completion-event insert whenever a successful completion event already exists, including an `INSERT OR REPLACE` attempt that would otherwise replace the existing row.
6. **Denied attempts.** A denied or failed bootstrap attempt must not consume the successful bootstrap guard. Denial/failure logging must use an appropriate distinct action/outcome and must never create a successful completion marker.
7. **Lifecycle.** The guard remains closed if the first Owner is later disabled. Recovery must be a separately designed, explicitly approved and audited process; it must not reopen first-Owner creation.

The exact DDL, trigger ordering, foreign-key behaviour and conflict handling remain subject to proof on the repository's pinned local D1/SQLite runtime. The independent PR #24 review found that its original Option E probe did not protect the completion audit event against a standalone insert, UPDATE or DELETE. Therefore, PR #24's Option E result is supporting evidence for the separate guard concept only; it is not acceptance evidence for this hardened design.

**Required local-only verification before implementation acceptance:**

1. The new ordered migration applies cleanly to a fresh local D1 database and after migrations `0001` and `0002`.
2. First bootstrap creates exactly one Owner, one guard row and one successful completion event.
3. A second bootstrap is rejected, including after the first Owner is disabled.
4. A denied-attempt-first sequence does not block a later legitimate first bootstrap.
5. A second guard-row insert, guard UPDATE, guard DELETE and guard `INSERT OR REPLACE` are rejected.
6. A standalone completion-event insert, a second completion event, completion-event UPDATE, completion-event DELETE and completion-event `INSERT OR REPLACE` are rejected.
7. A failure at each relevant statement in the batch leaves no partial Owner, guard or completion event.
8. Competing bootstrap attempts produce exactly one successful Owner, guard row and completion event.
9. Rejection tests assert the exact expected constraint/trigger error; an unrelated error must not count as a pass.
10. Tests are discovered and executed by the repository's normal `npm test` command, and run against disposable local D1 through pinned Wrangler `4.161.0`. SQLite-only tests are supporting evidence, not acceptance evidence.
11. All tests use synthetic identities and local-only databases; no remote D1 is accessed.

If any required scenario fails, stop and revise the design or implementation before acceptance. Do not weaken the invariant merely to make a test pass.

The separate guard table is not tamper-proof against a privileged database operator who can alter schema objects. It protects against ordinary application DML mistakes and concurrent duplicate attempts, not a malicious or compromised database administrator.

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
