# Stage 4B — Admin Data Model and Database Design

- Status: Partly approved. On 2026-11-29 the Owner approved the role matrix, the bootstrap requirements and the separation-of-duties rule (section 8). Other decisions remain open.
- Implementation: `migrations/0002_admin_users_and_audit_events.sql` and local D1 tests were merged in PR #16. No remote D1 operation is authorised by this document.
- Date: 2026-11-28
- Branch: `stage-4b/admin-data-design`
- Depends on: Stage 4A security documentation reconciliation and ADR-0001.

## 1. Purpose and scope

Define a small, provider-neutral D1 data model for manually provisioned administrators, fixed application roles and attributable audit events. The model must support server-side authorisation while keeping Cloudflare Access responsible for the proposed outer login/session.

This is a logical design, not executable SQL. It does not create tables, alter an existing database, configure Cloudflare Access, implement routes, provision an owner, or authorise deployment or remote D1 operations.

In scope:

- Stable mapping from a verified identity-provider identity to a local administrator.
- Explicit account activation/deactivation and a bounded role set.
- Audit records for security-sensitive and editorial actions.
- Referential integrity, uniqueness, indexes, retention and deletion rules.
- The decisions that must be approved before any migration is written.

Out of scope:

- Applicant accounts, profiles, CVs, ID documents or uploads.
- Public registration, invitations or self-service role changes.
- Passwords, password reset, application-managed sessions or refresh tokens.
- A database-driven permission editor or arbitrary custom roles.
- Cloudflare Access account setup, production credentials, deployment or remote D1.
- Editorial opportunity/source/evidence schema, which remains a separately scoped stage.

## 2. Design principles

1. **Provider identity is not application permission.** A valid Access JWT establishes an external identity only. The application must resolve its exact issuer and stable subject to one active local admin before granting any permission.
2. **Stable identity key.** Use the verified `issuer + subject` pair as the identity key. Do not use email as a unique identity key; email can change and is profile metadata.
3. **Manual provisioning only.** There is no public registration or automatic creation of admin rows when a valid JWT is seen.
4. **Fail closed.** Missing, unmapped, disabled or malformed identity data grants no access.
5. **Fixed least-privilege roles.** The initial role set is Owner, Editor and Reviewer. Role assignment and changes are owner-controlled and audited.
6. **Check on every request.** Resolve the active account and required permission on each protected server-side operation. Do not treat a previously loaded client-side role as authority.
7. **Minimal personal data.** Store only the provider-supplied email claim for admin contact/display, and do not assume it is verified unless the provider claim contract proves verification. Store the provider subject/issuer required for identity mapping. Never store the JWT, Access cookie or raw authentication headers.
8. **Auditable sensitive changes.** The relevant business change and its audit event must commit or roll back together.
9. **No hard deletion of administrators or audit history in ordinary operations.** Disable accounts; preserve historical attribution.
10. **Portable SQL.** Prefer SQLite-compatible types, constraints and indexes supported by D1. Avoid provider-specific database features unless separately justified.

## 3. Proposed logical entities

### 3.1 `admin_users`

One row represents one locally authorised human administrator.

| Field | Logical type | Required | Rules / purpose |
|---|---|---:|---|
| `id` | TEXT | Yes | Application-generated stable primary key (UUID or similarly collision-resistant opaque ID). |
| `identity_issuer` | TEXT | Yes | Exact verified JWT issuer; normalised only according to the verifier's documented issuer format. |
| `identity_subject` | TEXT | Yes | Exact non-empty verified JWT `sub`; treat as opaque and case-sensitive. |
| `email` | TEXT | Yes | Email claim supplied by the provider, trimmed and lowercased for display/contact only; verification status is not established by the current verifier, and it is not an identity key. |
| `role` | TEXT | Yes | CHECK constraint limited to `owner`, `editor`, `reviewer`. |
| `status` | TEXT | Yes | CHECK constraint limited to `active`, `disabled`; new provisioned accounts should default to disabled until explicitly activated. |
| `created_at` | TEXT | Yes | UTC ISO-8601 timestamp. |
| `updated_at` | TEXT | Yes | UTC ISO-8601 timestamp, updated with every account change. |
| `provisioned_by_admin_id` | TEXT | No | Nullable FK to `admin_users.id`; null only for the first controlled bootstrap account. |

Required constraints:

- Primary key on `id`.
- UNIQUE constraint on (`identity_issuer`, `identity_subject`).
- CHECK constraints for role and status.
- Foreign key from `provisioned_by_admin_id` to `admin_users.id`, with deletion restricted.
- Index on (`status`, `role`) for account administration if query patterns justify it; the unique identity index already supports identity lookup.
- Do not make email unique. Multiple provider identities can legitimately share an address, and email changes must not silently transfer an account.

Account lifecycle:

- After the first Owner exists, provision additional accounts through a future protected Owner-only operation.
- **Bootstrap requirements (Owner-approved 2026-11-29) and selected mechanism (Owner-selected 2026-11-30).** The first Owner is a bootstrap exception because no active Owner exists to approve activation. The approved requirements remain: the process must be controlled and operator-initiated, bind only to a freshly verified issuer/subject, create the initial Owner as active, and write the Owner plus completion event atomically. It must **not be an open public endpoint**, public registration, automatic first-login registration, a hard-coded identity or a migration containing a real identity. The Owner subsequently selected Design G: a success-scoped `admin.bootstrap_completed` audit marker protected by a partial unique index and triggers, implemented in migrations 0003/0004. Design G guarantees at most one successful completion marker; it does not independently enforce a sole-Owner invariant or prove that the marked Owner was first. Endpoint implementation and live use remain separately gated.
- Every subsequently provisioned account starts disabled; an active Owner explicitly activates it after confirming the intended issuer, subject, email and role.
- Role changes and activation/deactivation require an Owner permission check and an audit event in the same transaction.
- Deactivation takes effect on the next protected request because account status is checked on every request.
- Re-enabling requires an explicit Owner action and audit event.
- Do not delete an administrator row during normal operation. Preserve it as disabled so audit attribution remains valid.
- If an identity must be replaced because the provider subject changes, treat it as a controlled identity reassignment with re-authentication, Owner approval and an audit event; never silently match by email.

### 3.2 Roles and permissions

For the initial release, roles are a fixed application-level enum, not rows in a user-editable permissions table. Keep the permission map in reviewed server-side code, with deny-by-default behaviour for unknown actions and roles.

**Owner-approved 2026-11-29.** The following matrix carries forward the Stage 4 threat-model proposal. It is not yet enforced by any application code.

| Capability | Owner | Editor | Reviewer |
|---|---:|---:|---:|
| View admin dashboard | Yes | Yes | Yes |
| Create and edit drafts | Yes | Yes | No |
| Add or amend source/evidence references | Yes | Yes | Yes |
| Record human verification | Yes | No | Yes |
| Approve or reject editorially | Yes | No | Yes |
| Publish or unpublish | Yes | No | Yes |
| Close or archive | Yes | No | Yes |
| Provision, disable or change admin roles | Yes | No | No |
| Change security configuration | Yes | No | No |

Additional authorisation rules proposed:

- Every protected operation maps to a named permission; route visibility alone is insufficient.
- Reviewer approval is a human editorial decision and must be distinct from technical validation.
- **Separation of duties (Owner-approved 2026-11-29):** the application should prevent an account from approving its own draft where the workflow requires separation of duties. The single-Owner exception, and exactly when the rule applies, must still be agreed before the editorial workflow is implemented.
- Owner-only account and security actions must be enforced server-side, including direct API requests.
- No user may grant themselves a higher role.
- Unknown role, permission or action values are denied.

### 3.3 `admin_audit_events`

An append-only application audit ledger for security and administrative/editorial actions. It is separate from general debug logs.

| Field | Logical type | Required | Rules / purpose |
|---|---|---:|---|
| `id` | TEXT | Yes | Application-generated stable primary key. |
| `actor_admin_id` | TEXT | No | FK to `admin_users.id`; nullable for an unauthenticated/unknown actor security event that must not be misattributed. |
| `actor_issuer` | TEXT | No | Verified issuer when available; no raw token. |
| `actor_subject` | TEXT | No | Verified subject when available; no raw token. |
| `action` | TEXT | Yes | Bounded action name, e.g. `admin.activated`, `admin.role_changed`, `authz.denied`; validate against an application allowlist. |
| `target_type` | TEXT | No | Bounded entity type, e.g. `admin_user` or later `opportunity`. |
| `target_id` | TEXT | No | Opaque identifier of the affected entity. |
| `occurred_at` | TEXT | Yes | UTC ISO-8601 timestamp generated server-side. |
| `request_id` | TEXT | No | Non-secret correlation identifier, if available. |
| `change_summary` | TEXT | No | Small redacted JSON summary of changed field names and safe before/after values; never store tokens, secrets or private evidence. |
| `outcome` | TEXT | Yes | CHECK constraint such as `success`, `denied`, `failure`. |

Required constraints and indexes:

- Primary key on `id`.
- Foreign key from `actor_admin_id` to `admin_users.id`, with deletion restricted.
- CHECK constraint on `outcome`.
- Index on (`occurred_at`) for chronological review.
- Index on (`actor_admin_id`, `occurred_at`) for actor history.
- Index on (`target_type`, `target_id`, `occurred_at`) for entity history.
- Bound the size of `change_summary` in application validation; store only allowlisted fields.

Audit integrity rules:

- Audit events are inserted by server-side application code only. There is no admin UI or API to edit or delete them.
- For a sensitive change, write the data change and its audit event in one D1 transaction. If the audit insert fails, the sensitive change must fail too.
- Record both successful and denied sensitive actions where useful, but avoid creating an attacker-controlled logging/DoS path; validate and bound all event fields.
- Never log JWTs, cookies, authorization headers, passwords, secrets, full evidence contents or unnecessary personal data.
- Application-level append-only behaviour is not tamper-proof against a database owner or compromised database credentials. Do not describe this table as cryptographically immutable.
- **Initial development/testing retention (Owner-approved 2026-11-28):** retain audit records indefinitely; do not implement automatic deletion or expiry. Before production use, approve a formal retention period, privacy/legal basis, private export/backup process and secure disposal procedure.

## 4. Authentication-to-authorisation flow

For each protected server-side request:

1. Verify the signed `Cf-Access-Jwt-Assertion` using the configured issuer, exact audience, allowed algorithm, expiry/not-before claims and published JWKS as specified in ADR-0001.
2. Extract the verified issuer and stable subject. Treat email only as metadata.
3. Look up `admin_users` using the exact issuer/subject pair.
4. Deny if no row exists, the row is disabled, or required identity fields do not match the validated contract.
5. Load the current role from D1; do not accept a role from the browser, URL, request body or unsigned header.
6. Check the named permission for the requested operation. Deny by default.
7. For a permitted sensitive mutation, validate CSRF/origin protections, validate the input, perform the mutation and append the audit event in one transaction.
8. Return a generic denial to the client; do not disclose whether an identity is unmapped, disabled or lacks a specific privilege unless a safe admin-facing response is explicitly designed.

The application must not create an admin row as a side effect of successful JWT verification.

## 5. Sessions and revocation

No `admin_sessions` table is proposed for the initial Access-managed design.

- Cloudflare Access remains the proposed outer login/session provider.
- The application verifies the signed assertion and checks the local active account and role on every protected request.
- Local deactivation blocks the next request but does not itself revoke the user's Access session.
- Provider session expiry, logout and emergency Access revocation are separate controls and must be documented and tested before real use.
- Do not store Access cookies, JWTs or refresh tokens in D1.
- If a future decision selects application-managed sessions, design a separate session lifecycle and threat review first; do not quietly add session storage to this schema.

## 6. Deletion, retention and data handling

- Admin accounts are disabled, not hard-deleted, during ordinary account management.
- Foreign keys use restrictive deletion behaviour for administrators referenced by provisioning or audit history.
- Audit events are append-only through application behaviour; no ordinary update/delete operation is provided.
- Account email may be updated from a newly supplied provider email claim under a controlled, audited operation; treat it as unverified metadata unless the selected provider claim contract establishes verification; identity issuer/subject must not be automatically changed.
- **Audit retention decision (Owner-approved 2026-11-28):** retain audit events indefinitely during initial development and testing, with no automatic deletion. A formal retention period and private backup/export policy remain mandatory pre-production decisions.
- Backups containing admin metadata or audit history are private operational data and must never be committed to this public repository.
- Store no applicant information or uploaded evidence in this admin schema.

## 7. Migration and implementation sequence

Progress: steps 1, 2 and the database-level tests in step 4 were delivered by PR #16. The data-access layer, application-level tests and later steps are not implemented. The planned sequence was:

1. Inspect the current migration chain and D1 data-access conventions in the active repository.
2. Write a new ordered, reversible-where-practical SQLite-compatible migration for the agreed tables and indexes.
3. Add parameterised data-access functions with no client-side D1 binding exposure.
4. Add migration tests for constraints, unique issuer/subject, foreign keys, role/status rejection, account disablement and audit transaction behaviour.
5. Add server-side unit tests for identity mapping, role resolution and deny-by-default behaviour using simulated identities and local D1 only.
6. Require the complete project validation to pass in GitHub Actions CI; optional local execution may supplement but never replace the exact-commit CI result.
7. Review the migration diff and test evidence before any merge.

This design originally required the decisions below before any SQL was written. PR #16 was merged while some remain open. Later schema changes should use a new ordered migration that follows the repository's actual numbering and conventions.

## 8. Owner decisions

| Decision | Current proposal | Owner decision status |
|---|---|---|
| Initial owner provisioning | Owner-approved requirements (2026-11-29): controlled, operator-initiated process; freshly verified exact identity; active first Owner and atomic completion event; **not an open public endpoint**; no automatic first-login registration or real identity in public docs/migrations. | Design G selected by the Owner on 2026-11-30 and implemented by migrations 0003/0004; one successful completion marker only, not a sole-Owner invariant; endpoint implementation and live use remain separately gated. |
| Role matrix | Use the Owner / Editor / Reviewer matrix in section 3.2 | Approved as written 2026-11-29 |
| Separation of duties | A reviewer should not approve their own draft where practical | Rule approved 2026-11-29; single-Owner exception not yet defined |
| New account activation | Provision disabled, then Owner activates | Approve |
| Identity changes | Never auto-match by email; controlled reassignment with audit | Approve |
| Audit retention | Indefinite retention during initial development/testing; no automatic deletion | Approved for initial development on 2026-11-28; formal production retention and private backup policy remain open |
| Audit event scope | Account/security actions now; editorial events when editorial workflow exists | Confirm required event catalogue |
| Session model | Access-managed outer session; no app session table | Confirm after Access Free eligibility and runtime testing |
| Email changes | Update metadata from provider-supplied email claim through controlled operation; do not label verified without provider-contract evidence | Approve |

No actual owner email, provider subject, Access team domain, audience identifier, token, secret or production value belongs in this public design document.

## 9. Acceptance criteria for Stage 4B design

- [ ] Owner has reviewed and approved the identity key and account lifecycle.
- [x] Owner has approved or amended the fixed role set and complete permission matrix (2026-11-29).
- [x] Owner approved the first-Owner bootstrap requirements on 2026-11-29: controlled operator initiation, freshly verified exact identity, an active first Owner and atomic completion event; it must not be an open public endpoint, public registration or automatic first-login registration.
- [x] Owner selected Design G for the first-Owner completion marker on 2026-11-30; migrations 0003/0004 are merged and locally validated. Endpoint implementation and live-use gates remain outstanding.
- [ ] Owner has approved audit scope, append-only application behaviour and retention decision.
- [ ] Session/revocation responsibilities are documented consistently with ADR-0001.
- [ ] The final logical model has been checked against the actual current migration chain before SQL work is proposed.
- [ ] A separate implementation proposal and explicit approval exist before any migration or D1 operation.

## 10. Explicit safety boundary

This document makes no claim that admin accounts, roles, audit events or protected routes exist. It does not authorise application code changes, SQL migrations, local or remote D1 writes, Cloudflare Access configuration, deployment, real credentials, production data, paid services or billing changes. All such work requires its own reviewed scope and explicit approval.
