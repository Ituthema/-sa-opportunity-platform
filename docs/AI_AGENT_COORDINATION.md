# AI Agent Coordination — SA Opportunity Platform

- Status: Active operating standard.
- Last reconciled: 2026-11-29.
- Repository: `Ituthema/-sa-opportunity-platform`.
- Current baseline branch: `main`.
- Current baseline commit: `bd3919f3ca3e54305f2333ba19410592ce4c7bef` (merge commit for PR #19).
- Scope: development coordination only. This document does not authorise application, database, Cloudflare account, deployment, billing or production changes.

## 1. Purpose

ChatGPT and Claude collaborate on one codebase without duplicating implementation, conflicting over files, losing decisions between sessions, or treating an agent's report as proof.

GitHub is the authoritative project record. Agent conversations are working sessions, not the official record. The current repository, branches, Pull Requests, commits, CI results, task register and approved architecture must be checked before work is proposed or started.

## 2. Default agent roles

| Responsibility | ChatGPT | Claude |
|---|---|---|
| Project coordination and task sequencing | Lead | Consulted |
| Architecture consistency and decision records | Lead coordinator; challenge changes | Technical assessment |
| Task specification and acceptance criteria | Lead | Review for feasibility |
| Feature implementation | Only when explicitly assigned | Primary implementer by default |
| Tests | Define coverage and independently assess evidence | Implement and execute assigned tests |
| Independent code/security review | Primary reviewer of Claude work | Review ChatGPT work when assigned |
| Handover and status reconciliation | Maintains coordination record | Supplies implementation evidence |
| Final project approval | No | No |
| Final authority | User / repository owner | User / repository owner |

These are default responsibilities, not exclusive capabilities. A task may assign either agent as implementer, but it must name exactly one implementation owner and a different reviewer wherever practical. The agent that wrote a change must not be its sole reviewer.

## 3. Mandatory pre-flight checks

Before proposing implementation, the coordinating agent must inspect the live repository and establish:

1. Exact repository name and default branch.
2. Latest target-branch commit SHA and working branch.
3. Open Pull Requests and their status, changed files, checks and review findings.
4. Existing issues/task records and current agent assignments.
5. Relevant `AGENTS.md`, roadmap, architecture, security, data model and decision records.
6. Whether the requested capability or documentation already exists.
7. Dependencies, file overlap, migration ordering and approval gates.

Do not infer current status from old chat messages, old handovers or a remembered PR number. If GitHub cannot be inspected, report the limitation and do not claim the repository is current.

## 4. Task ownership and collision prevention

- Every task has a unique ID, description, implementation owner, reviewer, scope, dependencies, acceptance criteria, verification evidence and status.
- Only the named implementation owner may write implementation changes for that task.
- The other agent may investigate or review, but must not start a competing implementation.
- Check the task register and open PRs before creating or assigning a task.
- Assign one task branch per implementation task. Do not have both agents edit the same branch, Codespace working directory or file set concurrently.
- If parallel work is necessary, separate it by non-overlapping files and branches, and record the boundaries before either agent starts.
- A newly discovered adjacent task must be registered and assigned separately; do not silently expand scope.
- If a task's status, owner or base SHA is unclear, pause and reconcile it before editing.

## 5. Standard GitHub workflow

1. Coordinator verifies repository state and registers the task.
2. Owner approves any decision that is an explicit project approval gate.
3. Coordinator publishes the task specification, permitted/prohibited files and verification commands.
4. Implementer creates a task-specific branch from the verified base commit.
5. Implementer changes only the approved scope, runs the specified checks and opens a Pull Request.
6. Implementer posts the required handover evidence.
7. Reviewer inspects the actual diff, relevant surrounding code, tests, CI results and architecture/security implications.
8. Implementer addresses findings on the same task branch and reports the new commit SHA and test evidence.
9. User makes the final merge decision. Do not merge merely because CI passes or an agent recommends approval.
10. After merge, reconcile the task register and handover log against the actual merge commit and target branch.

Never push task implementation directly to `main`. Do not merge, deploy, provision resources, run destructive commands or modify remote databases without the required explicit approval.

## 6. Required task specification

Each task must record:

- Task ID and concise title.
- Problem and intended outcome.
- Status and priority.
- One implementation owner and one reviewer.
- Verified base branch and commit SHA.
- Dependencies and approval gates.
- In-scope files/areas and prohibited files/areas.
- Requirements and acceptance criteria.
- Tests and exact verification commands.
- Evidence required for completion.
- Related PR, implementation branch and final commit SHA.

Use the status vocabulary in `docs/development/TASK-REGISTER.md`. Do not mark a task complete based only on an agent's statement.

## 7. Required implementation handover

The implementer must report:

- Task ID and status.
- Repository, branch, base commit SHA and final commit SHA.
- PR URL.
- Files created, modified and deleted.
- Implementation summary and material technical decisions.
- Exact tests/commands executed and actual results.
- CI run/check links and outcomes, where available.
- Security/data-integrity considerations.
- Known limitations, unresolved findings and follow-up work.
- Recommended next action.

If a test was not run, state "not run" and why. Never describe a test as passed without observed evidence.

## 8. Independent review standard

The reviewer must inspect the actual GitHub diff and relevant source, not rely solely on the handover. Review requirements, architecture, authentication/authorisation boundaries, data integrity, migrations, error handling, maintainability, test coverage, documentation and regressions.

Findings must identify severity, affected file/area, evidence, impact and required correction. CI passing is necessary where required, but does not replace code review. The reviewer recommends approval, changes required or rejection; the user retains final authority.

## 9. Project-specific non-negotiable constraints

- Initial development budget remains R0.00. No paid API, hosting, subscription, add-on, billing activation or billable resource without explicit Owner approval.
- GitHub Codespaces is the primary development environment; instructions must remain usable from Android/browser workflows and must not assume a desktop computer.
- Cloudflare Workers Free and the existing D1 project are the established direction. No new resource provisioning or account configuration without approval.
- Keep this repository completely independent from `seta-careers-platform`.
- Human editorial control is permanent. No AI-dependent opportunity discovery, extraction, factual verification, editorial decisions or automatic publishing.
- No unverified opportunity records.
- No production deployment, destructive operation or remote D1 operation without the applicable explicit approval.
- Never commit secrets, real identities, production data, private evidence or private backups.
- Keep security checks server-side and deny by default.

## 10. Current verified coordination baseline

As of 2026-11-29:

- `main` points to merge commit `bd3919f3ca3e54305f2333ba19410592ce4c7bef`, which merged PR #19.
- PR #19 merged the seven-file documentation-only coordination workflow. Its final head was `f193935da9472e2559008829633339941bb1ae4a`.
- GitHub Actions CI run [#46233531136](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46233531136) completed successfully for that final head.
- The GitHub PR review endpoint returned no submitted reviews and the issue-comment endpoint returned no comments. Therefore, a Claude independent review is **not evidenced in GitHub**; do not claim that it occurred. A post-merge review can still be requested and recorded separately.
- PR #16 merged migration `0002_admin_users_and_audit_events.sql`; it was tested on local D1 only.
- PR #17 merged the documentation-only first-Owner bootstrap design.
- PR #18 recorded Owner approval of the role matrix, bootstrap requirements and separation-of-duties rule.
- The bootstrap mechanism, database guard/actor-attribution details and single-Owner separation-of-duties exception remain open decisions.
- No admin data-access layer, admin routes, role enforcement, remote D1 migration, Cloudflare Access account configuration or deployment is recorded as implemented/authorised by the current roadmap.
- The `main` branch is currently reported as unprotected by GitHub. The process rules in this document are therefore human-enforced unless branch protection is separately reviewed and approved.

Recheck all of these facts before relying on them in a later task. This snapshot is not a substitute for a live repository audit.
