# Stage 4B — Bootstrap Guard Feasibility and Single-Owner Exception Options

- Status: Historical Option E feasibility evidence only. Option E was superseded by the Owner-directed Design G decision on 2026-11-30. The current implementation is the audit-table completion marker in migrations 0003/0004, as recorded in [ADR-0002](adr/0002-first-owner-bootstrap-decisions.md). The variant results below remain historical probe results and must not be read as the current architecture or acceptance evidence for Design G.
- Date: 2026-11-29
- Base: `main` at `8403c11`
- Supplements: [First Owner Bootstrap Design](STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md) (PR #17). That document is not changed here.
- Scope: documentation and a local evidence script. No migration, application code, Access configuration, remote D1 operation or deployment.

## 1. Summary

| Question | Result | Evidence |
|---|---|---|
| Does the proposed unique index on the completion event stop a plain or concurrent second bootstrap? | Yes, locally | Probe, variant A |
| Is it a permanent one-time guard? | **No.** It failed 5 of 9 scenarios | Section 3 |
| Did any candidate pass all 9 scenarios in the original probe? | Yes: variant E; however, independent review found uncovered completion-event insert/UPDATE/DELETE cases | Section 3 and ADR-0002 |
| Can the "re-check, then insert" steps run inside one D1 transaction as written? | No. SQL `BEGIN` is rejected; enforcement must come from constraints or triggers inside `db.batch()` | Section 4 |
| Does the current JWT verifier limit token age? | No | Section 4 |
| Is the single-Owner separation-of-duties exception designed? | No; options remain proposals | Section 6; exception remains open |

## 2. Method

Run from the repository root after installing dependencies:

```
node docs/evidence/stage-4b-bootstrap-guard-probe.mjs
```

For each variant, the [script](evidence/stage-4b-bootstrap-guard-probe.mjs) applies migrations `0001` and `0002` plus a temporary guard migration to a disposable local D1 database through Wrangler 4.161.0. Each scenario starts from a fresh copy. The guard SQL exists only inside the script; no file is added to `migrations/`. All identities are synthetic.

The bootstrap attempt is one `db.batch()`, in this order so that foreign keys resolve:

```
 db.batch([
   1. INSERT admin_users          active Owner, no provisioner
   2. INSERT admin_bootstrap      variants D and E only
   3. INSERT admin_audit_events   admin.bootstrap_completed, success
 ])
        |
        +-- every statement succeeds --> commit
        +-- any statement fails -------> nothing persists
```

### Variants

| ID | Guard |
|---|---|
| A | Unique partial index on the audit action `admin.bootstrap_completed` (the PR #17 candidate) |
| B | A, limited to `outcome = 'success'` |
| C | Unique partial index allowing one `admin_users` row with no provisioner |
| D | `admin_bootstrap` table that can hold one row |
| E | D plus triggers that block a second insert, any update and any delete |

## 3. Observed results

`Pass` means the behaviour in the first column held.

| Scenario | A | B | C | D | E |
|---|---|---|---|---|---|
| First bootstrap succeeds | Pass | Pass | Pass | Pass | Pass |
| Plain second bootstrap rejected, nothing added | Pass | Pass | Pass | Pass | Pass |
| 20 concurrent attempts leave one Owner and one event | Pass | Pass | Pass | Pass | Pass |
| Failed audit insert rolls back, retry works | Pass | Pass | Pass | Pass | Pass |
| Logging a denied attempt first does not block bootstrap | **Fail** | Pass | Pass | Pass | Pass |
| Stays closed after deleting the guard record | **Fail** | **Fail** | Pass | **Fail** | Pass |
| Stays closed after all audit events are purged | **Fail** | **Fail** | Pass | Pass | Pass |
| Stays closed after an update of the guarded value | **Fail** | **Fail** | **Fail** | Pass | Pass |
| Stays closed against `INSERT OR REPLACE` | **Fail** | **Fail** | Pass | **Fail** | Pass |

C passes the deletion scenario because the audit event's restrictive foreign key blocks deleting the Owner. It passes the purge scenario because the guard is on the account row, which the purge leaves in place. An Owner row that is no longer referenced by any audit event could be deleted or replaced, which would reopen C; the script does not test that combined case.

## 4. Findings against the PR #17 design

| # | Design section | Finding | Suggested change |
|---:|---|---|---|
| 1 | 4.2 | A `denied` or `failure` event with the completion action consumes the guard, so bootstrap can never succeed | Do not hang the guard on an event that failed attempts may also write |
| 2 | 4.2 | An audit-based guard reopens if the event is deleted or updated, or overwritten by `INSERT OR REPLACE` | Keep the guard outside the audit table |
| 3 | 4.2 and the retention decision | Production retention and disposal are still to be defined. Disposing of the bootstrap event would reopen an audit-based guard | Same as 2 |
| 4 | 4.3, steps 1 and 2 | D1 rejects SQL `BEGIN`. Code cannot read, decide and then write inside one transaction; `db.batch()` runs a prepared list. The two steps also repeat each other | State that the database rejects the batch through a constraint or trigger |
| 5 | 3, requirement 2 | The verifier accepted an unexpired token issued 24 hours earlier, and one with no `iat` claim. It verifies at request time but does not limit token age | If a recent token is required, require `iat` and set a maximum age for the bootstrap request |

Finding 5 concerns token issue time only. It does not show when the person last signed in.

## 5. Guard recommendation

**Historical candidate only: variant E. Superseded Owner decision: Design G (audit-table completion marker).**

The Owner initially selected Option E on 2026-11-29, but on 2026-11-30 superseded it with Design G. The variant E probe remains historical evidence about the original separate-table candidate; it is not the selected architecture and its nine-scenario result is not proof of Design G. Design G's implemented audit-table marker and its limits are recorded in [ADR-0002](adr/0002-first-owner-bootstrap-decisions.md) and migrations 0003/0004. No migration or implementation is authorised by this historical feasibility report.

| Consideration | Variant E |
|---|---|
| Original probe scenarios | Passed all 9 scenarios listed in that probe; expanded completion-event cases were not covered |
| Independence from audit retention | Guard is a separate table |
| Schema change | New ordered migration (next number after the live chain): one table and three triggers |
| Portability | Trigger syntax is SQLite-specific and would need rewriting for PostgreSQL |
| Tamper resistance | Not tamper-proof. Anyone with direct database control can drop the triggers or table |
| Recovery | The guard never reopens. Owner recovery needs its own approved, audited procedure |
| Restore | Backups and restore tests must include the guard row |

If triggers are not acceptable, no tested trigger-free variant passed every scenario. C has the fewest failures, but a direct update of `provisioned_by_admin_id` reopens it.

C also enforces a different rule, "only one account has no provisioner", which the current schema does not. It can be considered separately from the bootstrap guard.

## 6. Single-Owner separation-of-duties exception

### 6.1 Where self-approval can arise under the approved matrix

| Account | Can author | Can approve | Self-approval possible |
|---|---|---|---|
| Owner | Drafts and evidence | Yes | Yes |
| Editor | Drafts and evidence | No | Only after a role change |
| Reviewer | Evidence | Yes | Yes, if adding or amending evidence counts as authoring |

With one Owner and no Reviewer, a rule with no exception means nothing the Owner drafts can be approved.

### 6.2 Options

| Option | Rule | Single-Owner launch | Main risk |
|---|---|---|---|
| 1. No exception | An author never approves their own record | Owner-authored records wait for a second approver | Publishing is blocked for a solo operator |
| 2. Conditional exception | Allowed only while exactly one active account can approve; requires a written reason and a distinct audit event | Works, and ends when a second approver is activated | The Owner can restore it by disabling the other approver (an audited action) |
| 3. Standing Owner exception | The Owner may always self-approve with a reason | Works | Separation becomes optional for the Owner |

**Recommended for approval: option 2**, with these definitions:

- **Author:** any account that created or edited the record's content or evidence since its last approval.
- **Applies to:** the editorial approval decision. Verification by the author stays allowed and recorded as its own event, matching [Editorial Workflow](EDITORIAL_WORKFLOW.md) section 3.
- **Condition:** count active accounts with the `owner` or `reviewer` role at the time of approval, on the server.
- **Evidence:** write the approval and an override event, for example `editorial.self_approval_override`, in the same batch.
- **Concurrency:** the condition must be enforced by the write itself, not by an earlier read (see finding 4).

The role matrix does not change. Enforcement depends on editorial tables that do not exist yet.

## 7. Decision status

The Owner decisions on bootstrap direction, current guard design, audit actor and temporary-route shutdown are recorded in [ADR-0002](adr/0002-first-owner-bootstrap-decisions.md). D-6 Option A is recorded: require numeric `iat`, reject values more than five seconds in the future and enforce a maximum token age; the maximum-age value remains pending verification against the actual Access session/re-authentication policy and Project Owner approval. An `iat` age limit does not prove recent IdP login because Access can renew application tokens while the global session remains valid. D-7's pre-live recovery gate is accepted; the recovery design/runbook itself remains unselected, unapproved and unauthorised.

- The current Owner-selected mechanism is Design G: a success-scoped completion marker in `admin_audit_events`, implemented by migrations 0003 and 0004. Design G is not the separate Option E guard table and does not enforce a sole-Owner database invariant.
- The single-Owner separation-of-duties exception remains undecided. Option 2 in section 6 is a recommendation only and has not been selected.

This historical feasibility report does not authorise a migration, application code, Access configuration, secrets, remote D1 or deployment.

## 8. Limitations

- Results come from local D1 only. Remote D1 behaviour, including applying a migration with triggers, was not tested.
- The concurrency scenario sends 20 requests to one local database instance. It is not a production load test.
- The script covers the original listed scenarios only. It does not test standalone completion-event insertion, completion-event UPDATE/DELETE, exact-error assertions, dropping schema objects, restoring from backup or direct administrator access.
- The original Option E probe is not a test of the selected Design G implementation. The Design G migration and focused tests are separately evidenced by PR #30 and PR #33 / migration 0004; the bootstrap endpoint's transaction and runtime behaviour remain unimplemented and untested.
- Request gating, CSRF, allowlist handling and shutdown steps in the PR #17 design were not tested.
