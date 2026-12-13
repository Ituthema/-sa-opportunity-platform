# Stage 4B — Owner Recovery Design

- **Task:** `STAGE4B-OWNER-RECOVERY-DESIGN`
- **Status:** Draft for independent security review and separate Project Owner acceptance; no recovery mechanism is approved by this document.
- **Decision gate:** ADR-0002 D-7 (accepted 2026-12-01).
- **Implementation owner:** ChatGPT (task-specific).
- **Independent reviewer:** Claude.
- **Date:** 2026-12-07
- **Scope:** Design and private-runbook specification only.

## 1. Purpose and security objective

Define a controlled way to restore access to an **existing** application Owner account after loss or compromise of the identity or access path used by that account.

The recovery process must not:
- create the first Owner or create a replacement Owner account;
- invoke, reopen, reuse, or weaken the first-Owner bootstrap endpoint;
- remove, alter, bypass, or reset the Design G `admin.bootstrap_completed` marker or its database protections;
- grant a new role, elevate a non-Owner, or silently reactivate a disabled account;
- rely on an email address, display name, browser-supplied identity, unsigned Access header, GitHub username, or possession of a repository link as proof of application Owner identity;
- use an undocumented direct database edit as an emergency shortcut.

The security objective is to restore the already-established trust relationship with the least privilege and smallest state change possible, while preserving an independently verifiable record of who authorised and performed each recovery action.

This document is a proposal. It is not an approval to perform recovery, alter production identity records, configure Cloudflare, create secrets, deploy code, or perform remote D1 operations.

## 2. Current architecture and constraints

The design must be read with:
- [ADR-0002](../adr/0002-first-owner-bootstrap-decisions.md), especially D-1 through D-7 and Design G;
- [the first-Owner bootstrap specification](STAGE4B_BOOTSTRAP_ENDPOINT_SPEC.md);
- migrations `0002_admin_users_and_audit_events.sql`, `0003_bootstrap_completion_guard.sql`, and `0004_admin_audit_events_without_rowid.sql`;
- the current Access JWT verifier and local admin identity/permission lookup.

Relevant facts:

1. `admin_users` maps an internal admin ID to an exact `identity_issuer` + `identity_subject` pair. The pair is unique. Email is profile metadata, not a stable recovery key.
2. A verified Cloudflare Access JWT establishes an external identity. It does not, by itself, establish local Owner authority.
3. The application authorises named permissions against an active local admin record. Browser-supplied role claims are not authoritative.
4. Design G guarantees at most one successful `admin.bootstrap_completed` audit marker. It does **not** guarantee a sole Owner or prove that an existing Owner was the first Owner.
5. The first-Owner bootstrap endpoint remains unimplemented and separately gated.
6. D-7 makes an independently reviewed, audited recovery design and private runbook a prerequisite for **live first-Owner bootstrap**. D-7 does not select or authorise a recovery mechanism.
7. Repository visibility is not a security boundary for the recovery runbook. The private operator runbook must remain in a separate, access-restricted system regardless of whether this repository is private, public, or shared with additional collaborators; it must never be committed to this repository. No credentials, tokens, recovery codes, private contacts, identity evidence, or secret operational values belong in source control.

## 3. Recovery categories

The process must distinguish three materially different cases.

### 3.1 Loss of access to the original identity

Examples: lost device, lost MFA authenticator, forgotten identity-provider password, or loss of access to the original identity-provider account.

**Preferred path:** recover the original identity through the identity provider's official account-recovery process, then authenticate through the existing Cloudflare Access policy. If the resulting verified issuer and subject exactly match the existing active Owner row, normal application authentication should work without changing D1.

This is the lowest-risk path because it restores the original identity rather than changing the application's trust mapping.

If the IdP changes the subject, cannot prove continuity, or cannot restore the original identity, stop. Do not treat a matching email address as equivalent identity proof. Proceed only to the separately approved fallback-design decision in section 6.

### 3.2 Suspected or confirmed compromise

Examples: stolen credentials, compromised MFA, unauthorised IdP recovery, compromised IdP administrator, compromised Cloudflare account, suspicious Owner activity, or suspected application/database tampering.

This is an incident-response case, not an ordinary account-recovery request.

The first objective is containment:
- suspend or revoke the affected identity/session through the relevant provider's supported control plane;
- disable the existing local account only through an explicitly approved and verified administrative procedure, where safe and available;
- preserve relevant security evidence and timestamps;
- avoid changing the identity binding while the attacker may retain control of either side;
- determine whether Cloudflare, the IdP, GitHub, application code, secrets, or D1 may also be compromised.

If the integrity of the identity provider, Cloudflare account, application code, or database cannot be established, halt recovery and escalate to a controlled incident investigation. Do not use the affected control plane as the sole proof that it is trustworthy.

### 3.3 Loss of all usable Owner identities

If no existing Owner can authenticate and the original identity cannot be restored, the ordinary recovery path is unavailable.

**Fail-closed rule:** no first-Owner bootstrap, no new Owner insertion, no self-service privilege escalation, and no unreviewed D1 identity rewrite. The platform remains unavailable to Owner-only operations until a separately approved recovery procedure is established and executed.

A proposed fallback may only recover an existing Owner record. It must never manufacture the first Owner or bypass the bootstrap completion guard. The exact fallback authority, verification method, and separation-of-duties exception remain unresolved and require explicit Project Owner decisions.

## 4. Proposed recovery architecture

### 4.1 Tier 1 — restore the original identity (preferred)

1. Open a recovery incident using a private case identifier. Do not put personal identity evidence in a public GitHub issue.
2. Verify that the request concerns an existing Owner record using trusted, pre-existing administrative records. Do not disclose the stored subject or other sensitive identifiers to an unverified requester.
3. Direct the claimant to the identity provider's official recovery channel. The platform team must not collect passwords, MFA codes, recovery codes, session cookies, or Access JWTs.
4. The claimant completes the IdP's recovery process independently.
5. The operator confirms through the normal Cloudflare Access flow that the signed JWT is valid and that its verified issuer and subject exactly match the existing active Owner row.
6. Confirm that the local account remains active and has its expected Owner role and permissions. Do not infer the role from IdP claims.
7. Review recent audit/security activity for signs of compromise. If compromise is suspected, move to incident containment rather than simply restoring access.
8. Record the case outcome in the private incident record. Public records may contain only a non-sensitive case reference and high-level disposition.

**Expected application-data effect:** none. No D1 write, identity re-binding, role change, status change, or bootstrap-marker change should be needed.

### 4.2 Tier 2 — exceptional recovery of an existing Owner record (not approved)

This is a design option for the case where the original issuer/subject cannot be restored. It is not selected, implemented, or authorised.

Any proposal to change the identity binding of an existing Owner row is a high-risk security operation. Before such a path can be used, a separate implementation/operations specification must define:
- the independent evidence required to prove the claimant is the legitimate existing Owner;
- the trusted authority allowed to approve the operation;
- how the new identity is verified independently before binding;
- how the old identity is disabled/revoked and how concurrent use is prevented;
- how the exact existing Owner row is identified without exposing its sensitive identifiers;
- how the issuer/subject uniqueness constraint and all related references are preserved;
- how the update and its audit event are made atomic, with exact postcondition checks;
- how ambiguous database outcomes are reconciled without blindly retrying;
- how rollback or forward-recovery is performed if the new identity cannot authenticate;
- how the event is independently reviewed and monitored after completion.

**Proposed invariant:** an exceptional re-binding operation may update only the identity fields of one already-existing Owner row. It must not insert an `admin_users` row, change the row's role, reactivate a disabled row, or alter the bootstrap completion marker. If the existing Owner row cannot be located and verified, stop.

The database schema currently has no dedicated Owner-recovery workflow or recovery-specific transaction. Do not infer that this proposed operation can be safely performed using the current application. A future implementation would require a separate design, tests, independent review, and explicit approval for any remote D1 action.

### 4.3 No third tier through bootstrap

The bootstrap endpoint is not a recovery endpoint. It must not be made available as a fallback, even temporarily. A missing Owner identity, disabled Owner, changed IdP subject, lost MFA device, or inaccessible Cloudflare account must never be treated as proof that first-Owner bootstrap should be reopened.

## 5. Threat model and required controls

| Threat or failure | Required control / fail-closed response |
|---|---|
| Claimant knows the Owner's email or public profile | Email/profile match is insufficient; require verified original issuer/subject or a separately approved fallback proofing ceremony. |
| Attacker controls the Owner's email inbox | Do not use email reset links as sole proof of application Owner authority. |
| Lost or stolen MFA device | Use IdP's official recovery; do not collect or bypass MFA codes in the application. |
| Attacker persuades IdP support to reset account | Require independent review of the IdP recovery evidence and examine account security history before restoring privileged access. |
| Compromised IdP administrator | Treat the IdP trust root as suspect; suspend recovery until the IdP control plane is independently secured. |
| Compromised Cloudflare account or Access policy | Treat Access assertions as untrusted until the account/policy is secured and verified independently; do not change D1 bindings during uncertainty. |
| Compromised GitHub account/repository | GitHub access alone is not proof of Owner identity; secure repository and deployment controls separately. |
| Compromised application or D1 operator | Preserve evidence; require independent source/schema/data-integrity verification before trusting recovery state. |
| Two simultaneous recovery requests | One case owner, one approved operation, idempotent case reference, and a transaction-level uniqueness/postcondition check; concurrent or conflicting cases stop for review. |
| Insider or social-engineering abuse | Separation of duties, out-of-band verification, least privilege, immutable external case record, and independent approval for exceptional re-binding. |
| Recovery approver unavailable | No emergency bypass. Escalate to the pre-designated recovery authority; if none exists, remain locked out. |
| Recovery attempt fails or database outcome is ambiguous | Do not retry blindly; preserve evidence, reconcile state under a separately approved procedure, and obtain independent review. |
| Attempt to reset bootstrap guard | Prohibited; any such request is denied and escalated as a security incident. |

## 6. Decisions required before any exceptional recovery mechanism is approved

These are deliberately unresolved. Independent review must assess them, and the Project Owner must decide them before a fallback mechanism can be considered approved.

1. **Recovery authority:** who may initiate, verify, approve, and execute a recovery when no Owner can sign in?
2. **Separation of duties:** should exceptional identity re-binding require two distinct human approvers? If a single-Owner separation-of-duties exception is contemplated, it must be separately and explicitly decided; this document does not assume one.
3. **Independent proofing:** which pre-established evidence and channels can establish continuity without relying on the potentially compromised account, email, device, or control plane?
4. **Recovery custodian availability:** who holds the authority and how is their identity/availability maintained without publishing private contact information?
5. **Fallback identity provider:** is recovery limited to restoring the original issuer/subject, or may a new verified issuer/subject be bound to the same existing Owner row after a separately approved ceremony?
6. **Disabled Owner handling:** the proposed default is not to reactivate a disabled account as part of identity recovery. Any reactivation needs its own explicit authorisation and review.
7. **Incident declaration and escalation:** what evidence triggers a compromise incident, and who has authority to declare it?
8. **Audit storage and retention:** how will the private case evidence be retained, protected, and linked to application audit events without copying sensitive evidence into D1 or public GitHub?
9. **Emergency availability:** what is the accepted maximum period of Owner unavailability? No security control should be weakened merely to meet an availability target.

Until these decisions are resolved, Tier 2 exceptional recovery remains **not approved**.

## 7. Audit and evidence requirements

Every recovery case must have a unique, non-sensitive case reference and a private record of:
- request receipt and classification (loss, compromise, or total lockout);
- the existing local account reference, stored only in the restricted record;
- evidence sources checked, verification outcomes, reviewer identities, timestamps, and approval decisions;
- containment actions and the reason for each;
- exact actions performed and the operator responsible;
- pre- and post-operation state checks;
- application audit event IDs, where events are written;
- final disposition, unresolved risks, and monitoring period.

Application audit events should use fixed action names such as:
- `admin.owner_recovery_started`
- `admin.owner_recovery_denied`
- `admin.owner_recovery_failed`
- `admin.owner_recovery_completed`
- `admin.owner_recovery_cancelled`

These names are proposals, not a schema or implementation decision. Events must not include passwords, tokens, cookies, MFA/recovery codes, secret values, full identity documents, or unnecessary personal data. Actor fields must reflect the actual authenticated actor; never fabricate an existing Owner as approver. If no authenticated admin actor exists, the audit design must explicitly represent the external operator/case authority without inventing a local admin identity.

D1 audit events are not a substitute for a separate protected incident/case record. Design G's marker remains untouched. Any future event schema or write path requires a separate reviewed implementation decision.

## 8. Containment, rollback, and post-recovery checks

Before any exceptional operation:
- preserve the pre-recovery state and relevant logs in the approved private evidence store;
- verify the affected identity and relevant control planes are secure;
- confirm the exact target account and the approved action;
- prepare a tested rollback or forward-recovery plan;
- ensure the operation can be stopped without creating a new Owner or reopening bootstrap.

After Tier 1 recovery:
- verify normal Access JWT validation and exact existing issuer/subject mapping;
- verify the existing account's status, role, and permission checks;
- review recent sign-ins and privileged actions;
- revoke obsolete sessions/credentials through the relevant provider where supported;
- monitor for unexpected identity, role, status, or permission changes.

After any future Tier 2 operation, additional independent verification must confirm:
- exactly the intended existing Owner row was affected;
- no admin row was inserted or deleted;
- role and status were unchanged unless separately approved;
- the new identity binding is exact and unique;
- the audit event and private case record agree;
- the bootstrap completion marker and its protections are unchanged;
- no unexpected session or permission remains active.

If any postcondition fails or cannot be proven, suspend further recovery actions and escalate. Do not improvise a second write.

## 9. Private operator runbook specification

The actual runbook must be a separate, access-restricted operational artifact. It must not be committed to this repository or another source-controlled project location, regardless of repository visibility or collaborator access; it must not be pasted into public issues/PRs or stored in a public project file.

### Storage and access
- Store in an Owner-approved encrypted password manager, secure document vault, or equivalent access-controlled system.
- Restrict access to named recovery custodians and reviewers; enforce MFA and access logging.
- Keep a protected offline recovery copy only if the Owner approves the storage and custody model.
- Review access periodically and immediately after personnel, device, IdP, or security changes.
- Do not place passwords, tokens, cookies, recovery codes, private identity documents, secret values, or private contact details in GitHub.

### Required runbook sections
1. Document owner, version, approval date, reviewers, classification, and next review date.
2. Recovery authority and separation-of-duties matrix, including the unresolved single-Owner exception once decided.
3. Private contact/escalation tree and out-of-band channel instructions.
4. Case creation, identity verification, evidence minimisation, and incident classification steps.
5. Tier 1 IdP recovery procedure and exact expected verification outcome.
6. Explicit stop conditions and escalation when original identity restoration fails.
7. Tier 2 procedure only if separately approved, including exact authorisation, prechecks, transaction/postcondition checks, rollback, and independent verification.
8. Containment and revocation procedures for compromised IdP, Cloudflare, GitHub, application, or D1 control planes.
9. Audit/case record handling, evidence retention, and secure disposal rules.
10. Post-recovery monitoring and incident closure criteria.
11. Periodic tabletop exercise procedure using synthetic identities and non-production resources.
12. Version history and a process for revoking an obsolete copy.

The runbook must not contain reusable bootstrap credentials or a procedure to reset/recreate the bootstrap marker. It must state prominently: **Owner recovery never creates the first Owner and never reopens first-Owner bootstrap.**

No actual private runbook has been created or approved by this task.

## 10. Testing and assurance required before operational approval

This design task performs no tests or recovery exercise. Before a future mechanism is approved:
- conduct a tabletop exercise for lost MFA, IdP compromise, Cloudflare compromise, total Owner lockout, unavailable custodian, and ambiguous D1 outcome;
- use synthetic identities and non-production resources only;
- independently verify the normal Tier 1 path does not require a D1 write;
- if Tier 2 is ever approved, prove the exact transaction, rollback, idempotency, uniqueness, audit, and postcondition behaviour in disposable local D1 before considering a remote operation;
- review the complete implementation diff and tests independently;
- obtain explicit Project Owner approval for any remote D1 action, Cloudflare configuration, secret, deployment, or production change.

## 11. Explicit non-scope and approval gates

This document does not:
- select or approve Tier 2 identity re-binding;
- decide the single-Owner separation-of-duties exception;
- create or store the private operator runbook;
- implement a recovery route, endpoint, UI, API, database operation, migration, or test;
- change an admin account, identity binding, role, status, audit record, or bootstrap marker;
- configure Cloudflare Access, identity providers, secrets, or environment settings;
- perform local or remote D1 operations;
- deploy to staging or production;
- approve billing, paid services, or plan upgrades.

Each of these requires a separate, explicit decision and appropriate independent review.

## 12. Acceptance and handover

This design is ready for independent review when the reviewer has checked:
- consistency with ADR-0002 and D-7;
- strict separation between identity-provider recovery, existing Owner recovery, and first-Owner bootstrap;
- absence of a recovery bypass or sole-Owner claim;
- threat coverage, fail-closed rules, audit requirements, and private-runbook protections;
- all unresolved Owner decisions and approval boundaries.

Claude must independently review the complete document at the exact final PR head. The Project Owner must then accept, amend, or reject the proposed design. Only after those gates may a separate private-runbook creation task or recovery implementation proposal be considered.

**Current disposition:** Draft only. No recovery mechanism, exceptional identity re-binding, private runbook, recovery execution, or live bootstrap is approved.
