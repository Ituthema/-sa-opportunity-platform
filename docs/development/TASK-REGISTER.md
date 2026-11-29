# Shared Development Task Register

- Last reconciled: 2026-11-29.
- Authority: current GitHub state and merged repository documentation.
- Update this register whenever a task is assigned, changes status, is blocked, enters review or merges.

## Status definitions

| Status | Meaning |
|---|---|
| Proposed | Identified but not yet authorised/assigned for implementation. |
| Assigned | One implementation owner and reviewer are recorded. |
| In progress | The named owner has started work on the assigned branch. |
| Blocked | Work cannot proceed until a named dependency or approval is resolved. |
| Review required | Implementation is submitted; independent review is outstanding. |
| Changes required | Reviewer identified findings that must be addressed. |
| Approved | Independent review and required checks passed; awaiting Owner merge decision. |
| Merged | Verified as merged into the target branch. |
| Deferred | Owner/coordinator deliberately postponed the task. |
| Rejected | Owner rejected the proposed task or implementation. |

## Active coordination tasks

| Task ID | Description | Owner | Reviewer | Base / branch / PR | Dependencies | Acceptance criteria | Status |
|---|---|---|---|---|---|---|---|
| COORD-001 | Establish the shared two-agent workflow, ownership rules, handover and task tracking documentation. | ChatGPT | Claude | Base `main@8403c11a6a8136639f9097d24eb30ec0f5be7743`; branch `docs/ai-agent-coordination`; [PR #19](https://github.com/Ituthema/-sa-opportunity-platform/pull/19). | Live repository audit. | Shared rules are documented; existing `AGENTS.md` is extended rather than duplicated; task register, assignments and handover log exist; docs-only diff; no application, SQL, infrastructure or account changes. | Review required |
| STAGE4B-BOOTSTRAP-DECISIONS | Review and decide the remaining first-Owner bootstrap design choices before implementation is specified. | Unassigned | ChatGPT (technical review) | Existing design: `docs/STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md`; merged PR #17. | Owner decisions on the recommended approach, database-enforced one-time guard, audit actor attribution and route shutdown/removal. | Decisions are explicitly recorded in a reviewed ADR/design update; no implementation begins before the decisions and required approval gates are satisfied. | Proposed |
| STAGE4B-ADMIN-APPLICATION-LAYER | Plan the future admin data-access, identity mapping and server-side role enforcement work after bootstrap/design dependencies are resolved. | Unassigned | ChatGPT | Main baseline must be rechecked when assigned. | Bootstrap design decisions; route inventory; Access/runtime feasibility and explicit Owner approvals where required. | A separate task specification exists; server-side deny-by-default authorisation and tests are defined; no premature route or production implementation. | Blocked |

## Recently completed repository work (historical record)

| Task / PR | Description | Evidence | Status |
|---|---|---|---|
| PR #16 | Admin identity and audit schema migration | Merged to `main`; migration `0002_admin_users_and_audit_events.sql`; tests use local/in-memory SQLite/D1-compatible test setup as described in PR. No remote D1 operation. | Merged |
| PR #17 | First-Owner bootstrap design proposal | Merged documentation-only design; implementation decisions remain open. | Merged |
| PR #18 | Record Stage 4B Owner approvals and migration status | Merged to `main` as `8403c11a6a8136639f9097d24eb30ec0f5be7743`. | Merged |

## Assignment rules

1. Do not create a second task for work already listed here or in an open PR.
2. A task has exactly one implementation owner at a time.
3. Reviewer is not the implementation owner.
4. Reassignments require a register update explaining why and identifying the new owner.
5. Record exact branch and commit SHAs; never use a shortened SHA as the only evidence.
6. A merged PR is not proof that dependent production work is complete.
7. Keep completed tasks for traceability; do not recycle task IDs.
8. Before each new assignment, reconcile this register with GitHub issues, open PRs, branches and the latest target-branch commit.
