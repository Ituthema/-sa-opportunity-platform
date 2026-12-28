# AI Agent Coordination — SA Opportunity Platform

- Status: Active operating standard.
- Last reconciled: 2026-12-28.
- Repository: `Ituthema/-sa-opportunity-platform`.
- Current baseline branch: `main`.
- Current baseline commit: `167ac64f27548c51baf86f8dad1d2107be0c7963` (merge commit for PR #102).
- Current open review: [PR #109 — main-branch ruleset readiness proposal](https://github.com/Ituthema/-sa-opportunity-platform/pull/109), documentation/configuration proposal only; no live ruleset changes.
- Scope: development coordination only. This document does not authorise application, database, Cloudflare account, deployment, billing or production changes.

## 1. Purpose

ChatGPT and Claude collaborate on one codebase without duplicating implementation, conflicting over files, losing decisions between sessions, or treating an agent's report as proof.

GitHub is the authoritative project record. Agent conversations are working sessions, not the official record. The current repository, branches, Pull Requests, commits, CI results, task register and approved architecture must be checked before work is proposed or started.

## 2. Shared capabilities, task ownership and delegated authority

ChatGPT and Claude are complementary agents with no permanently exclusive implementation, coordination, research, testing, documentation or review role. Allocate each task according to capability, available tools, repository access, availability and the task's requirements.

| Responsibility | ChatGPT | Claude |
|---|---|---|
| Project coordination, architecture, research and task sequencing | May lead or contribute when assigned | May lead or contribute when assigned |
| Specification and acceptance criteria | May author or review | May author or review |
| Feature/documentation implementation | May implement when assigned | May implement when assigned |
| Tests and verification | May develop/run when equipped | May develop/run when equipped |
| Independent review and security analysis | May independently review Claude or other work | May independently review ChatGPT or other work |
| Handover and status reconciliation | Shared, task-specific | Shared, task-specific |
| Delegated task-level approvals | Equivalent delegated authority | Equivalent delegated authority |

Every active task must have exactly one recorded implementation owner at a time. Name a separate reviewer wherever independent review is required; the implementation author must not be the sole reviewer of their own change. The Project Owner may reassign ownership or divide work into non-overlapping subtasks.

### Review authorship and relay attribution

Use the following attribution when ChatGPT relays a Claude-authored review to GitHub:

**“Claude independent review (authored by Claude; relayed and posted by ChatGPT on Claude’s behalf).”**

Claude is the author of the review: its technical analysis, findings and verdict must be credited to Claude. ChatGPT is the messenger/relay only and must not imply that Claude's GitHub account submitted a formal review. The relay must state that it is not a formal GitHub review submission from Claude's account, identify the exact reviewed head SHA, and preserve the review's meaning. Before posting, check the PR timeline for an equivalent existing relay to avoid duplication. A concise labelled summary is permitted only if it faithfully preserves all material findings, severity, conditions and verdict; otherwise relay the full review.

### Delegated approval parity

The Project Owner has authorised ChatGPT and Claude to exercise equivalent delegated authority to grant task-level technical, independent-review and other approvals expressly required and delegated to collaborators for their assigned responsibilities. Within that delegated scope, either agent's approval has the same standing; neither agent has a superior default approval rank.

This authority is decision authority, not a grant or alteration of GitHub account permissions. On 2026-12-28 the Project Owner expressly authorised Claude to use the GitHub connectors for `itumelengthema24-alt` (ID `364972666`, previously reported by Claude), `alice1thema` (ID `290375397`, reported in Claude's review of `9ea721b301c9040f2b4f48a738f1e037d2b83c34`, PR comment #8151494811) and the Project Owner account `Ituthema` (ID `94208070`). Claude subsequently reported `Ituthema` in its review of `31cd9321bd13aa6696b6f3920d6c12ee3a57509a` (PR comment #8151857865). The `alice1thema` session's attempted PR comment returned HTTP 403 (`Resource not accessible by integration`); that failure does not establish the account's repository permission. The prior `itumelengthema24-alt` permission check reported `write`; do not infer the `alice1thema` session's permission from the 403. One other person is Owner-stated to control `itumelengthema24-alt`, `alice1thema` and `itumelengthema90-collab`; treat those three accounts as one human for review independence. The Project Owner directs Claude. Therefore, an approval or review authored by Claude and submitted through any of the three authorised connectors—including `Ituthema`—is Claude's own AI-authored approval, not an independent human approval. **The Project Owner confirms that Claude's GitHub connector access is read-only:** Claude may inspect repository content and GitHub records but cannot directly create or modify repository content, push commits, or post GitHub comments/reviews through that connector. ChatGPT may relay Claude-authored reviews as expressly authorised, with clear authorship/posting attribution and a duplicate check. A GitHub user's account-level `write` or `admin` role does not, by itself, establish that Claude's connector token has those capabilities; distinguish underlying account permissions from the connector's effective access scope. Connector authorisation does not grant or imply ruleset bypass eligibility. ChatGPT may relay Claude-authored approvals and review verdicts as described above; a relay is not a formal GitHub review submitted from Claude's own account.

Delegated authority does not transfer or dilute decisions expressly reserved to the Project Owner. The Owner retains final authority over project-wide priorities, architecture decisions, scope changes, reserved acceptance gates, production deployment/live activation, remote database operations, paid services/billing, destructive operations, and any matter the Owner explicitly reserves. Neither agent may override an explicit Owner decision or bypass a separate Owner-approval gate. The Owner may change or revoke delegation at any time.

### Independent AI reviewers and connector boundaries

Claude, Gemini.ai and any other AI agent explicitly assigned by the Project Owner may perform independent review tasks. This is an eligibility policy, not a permanent assignment: each task must name its reviewer(s), exact review scope and exact commit/PR head. The reviewer must have access sufficient to inspect the relevant evidence and must not be the sole reviewer of their own implementation.

- **Claude's GitHub connector access is read-only.** Claude cannot directly write to the repository or post GitHub comments/reviews through that connector. ChatGPT may post an explicitly attributed relay of Claude-authored review content after checking for an equivalent existing comment. Other AI agents may use only the capabilities available through their own connected accounts/integrations and the Project Owner's task-specific authorisation, subject to one-owner collision controls and approval gates.
- The Project Owner authorises Claude to use connector identities `itumelengthema24-alt` (`364972666`), `alice1thema` (`290375397`) and `Ituthema` (`94208070`) as of 2026-12-28. Session-reported identity must be recorded per review; a 403 is not proof of repository permission. The three collaborator accounts `itumelengthema24-alt`, `alice1thema` and `itumelengthema90-collab` are one Owner-stated human controller. Because the Project Owner directs Claude, Claude's own approvals through any connector, including the Owner's `Ituthema` account, are not independent human approvals.
- Claude's GitHub connector is read-only even where an underlying GitHub user account has broader account-level permissions. Do not conflate the account's repository role with the connector token's effective access scope. Claude cannot directly exercise write/admin operations through its read-only connector; any relay is a separate ChatGPT action and must be attributed. Gemini.ai and other agents have only the capabilities of their own connected integrations, as authorised for the task. Do not guess or manufacture GitHub usernames, numeric IDs or integration IDs.
- An AI-authored review may be relayed by an authorised agent. The relay must attribute the analysis and verdict to the originating AI, identify the exact reviewed head, state who posted the relay, and disclose that it is not a formal review submitted from the originating agent's GitHub account. Check for an equivalent existing comment before posting.
- A Project Owner bypass actor must be an actual, verified GitHub identity supported by the ruleset API. Include only the Project Owner and collaborator accounts explicitly designated by the Owner and verified against live repository permissions and numeric GitHub IDs. AI reviewer eligibility does not imply bypass eligibility. For PR #109's proposal, `Ituthema` (GitHub user ID `94208070`) is the sole bypass actor in `protect-main-review-approval.json`; its repository `admin` role also permits editing or disabling the separate core ruleset. This account-level authority is distinct from Claude's read-only connector token scope.
- If an AI agent is separately granted or uses a verifiable GitHub identity, assess the underlying account's actual permissions independently. Claude's connector access remains read-only under the Project Owner's instruction; account-level `write`/`admin` permissions must not be represented as Claude connector write access. Do not treat reviews from an account controlled by the implementation agent or the same AI reviewer as independent approval. Any permission reduction or account change requires separate Project Owner approval.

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
- Assign one task branch per implementation task. Do not have both agents edit the same branch, shared working directory or file set concurrently.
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
9. The delegated merge authority may merge only when the independent reviewer approves the exact final head, required CI passes on that exact head, scope is authorised, and no blocker or separate Owner-approval gate remains. Either agent may grant the delegated task-level approval within the authority above; merge execution still requires the applicable repository permission. Do not merge merely because CI passes.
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

Findings must identify severity, affected file/area, evidence, impact and required correction. CI passing is necessary where required, but does not replace code review. The reviewer records an attributable approval, changes-required verdict or rejection. ChatGPT and Claude have equivalent delegated task-level approval standing within the scope above. Project Owner-reserved decisions and approval gates remain controlling.

## 9. Project-specific non-negotiable constraints

- Initial development budget remains R0.00. No paid API, hosting, subscription, add-on, billing activation or billable resource without explicit Owner approval.
- No interactive cloud IDE or hosted development workspace is required. GitHub Actions hosted runners are the standard execution environment for repeatable validation. Agents may use their available GitHub integrations or another compatible environment; the Project Owner must not be required to open a development workspace or run terminal commands. Keep the workflow usable from Android through GitHub, ChatGPT and Claude integrations.
- Cloudflare Workers Free and the existing D1 project are the established direction. No new resource provisioning or account configuration without approval.
- Keep this repository completely independent from `seta-careers-platform`.
- Human editorial control is permanent. No AI-dependent opportunity discovery, extraction, factual verification, editorial decisions or automatic publishing.
- No unverified opportunity records.
- No production deployment, destructive operation or remote D1 operation without the applicable explicit approval.
- Never commit secrets, real identities, production data, private evidence or private backups.
- Keep security checks server-side and deny by default.

## 10. Development and validation environment

- No interactive workspace dependency: do not ask the Project Owner to open a hosted IDE, install tools there, or run terminal commands there.
- GitHub Actions hosted runners execute the standard install, test, Astro diagnostics, build and local-only D1 migration-validation workflow. Record the exact commit SHA and run URL for CI evidence.
- ChatGPT and Claude may use available GitHub integrations, connected tools or another compatible environment. Preserve one implementation owner per task, a separate reviewer where required, and task-specific branches/PRs.
- The Project Owner can review PRs, CI results, comments and approvals through GitHub mobile and communicate with either agent. A desktop or local terminal is not a prerequisite.
- Local execution is optional. If a command cannot be executed with available tools, report it as not run; never claim local or remote verification without observed evidence.
- Hosted CI must use local disposable D1 for migration tests and must not access production secrets, remote D1, deployment or billing without separate explicit approval.

## 11. Current verified coordination baseline

### Historical snapshot — 2026-11-29 (preserved for chronology; not current repository status)

The following facts describe the repository as it stood on 2026-11-29 and must not be used as current branch, PR or CI state:

- `main` points to merge commit `b00ec13ccc8ef23bd91db8526c90130cf3ad3493`, which merged PR #20.
- PR #19 merged the seven-file documentation-only coordination workflow. Its final head was `f193935da9472e2559008829633339941bb1ae4a`; merge commit `bd3919f3ca3e54305f2333ba19410592ce4c7bef`.
- GitHub Actions CI run [#46233531136](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46233531136) completed successfully for PR #19.
- PR #20 reconciled the task and agent coordination records after PR #19. It merged as `b00ec13ccc8ef23bd91db8526c90130cf3ad3493`; GitHub Actions CI run [#46234064162](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46234064162) completed successfully.
- GitHub has no submitted independent Claude review record for PR #19 in the review endpoint checked during reconciliation. A post-merge review remains tracked separately; do not claim that it occurred.
- PR #21 is currently open and adds the read-only Stage 4B security readiness report. It does not implement code or SQL. Its CI/review state must be rechecked before relying on it.
- PR #16 merged migration `0002_admin_users_and_audit_events.sql`; validation was local-only. No remote D1 operation was performed.
- PR #17 merged the documentation-only first-Owner bootstrap design.
- PR #18 recorded Owner approval of the role matrix, bootstrap requirements and separation-of-duties rule.
- The bootstrap mechanism, database one-time guard, actor attribution and temporary-route shutdown decisions remain open pending explicit Owner approval.
- No admin data-access layer, admin routes, role enforcement, remote D1 migration, Cloudflare Access account configuration or deployment is recorded as implemented/authorised.
- The `main` branch was reported as unprotected by GitHub during the earlier live check. Recheck branch protection before relying on that status; no setting change is authorised.

Recheck all of these facts before relying on them in a later task. This snapshot is not a substitute for a live repository audit.
