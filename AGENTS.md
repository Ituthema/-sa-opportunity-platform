# Repository working rules

## Project identity and constraints
- This repository is the independent South African Opportunity Platform.
- Never import, copy, depend on, or modify the separate `seta-careers-platform` project.
- Initial development budget is R0.00. Do not activate paid plans, subscriptions, domains, APIs, add-ons or billable resources.
- Do not deploy or provision Cloudflare resources without separate explicit approval.
- Work from Android/browser-friendly GitHub workflows; do not assume a desktop computer.

## Editorial control
- A human must discover, verify, approve, publish, close and archive opportunity records.
- Technical validation may flag issues but must never make factual or editorial decisions.
- No AI-dependent extraction, verification or automatic publication.

## Security and data
- Never commit secrets, real credentials, production data, private evidence or private backups.
- Keep all admin authentication and authorisation server-side.
- Use parameterised SQL and restrict public reads to approved published records.
- Do not collect applicant CVs, identity documents or application fees in the initial platform.
- Keep migrations ordered and portable; document schema changes.

## Development
- Pin direct dependency versions and review updates deliberately.
- Add tests for data-access and editorial rules.
- CI must use standard GitHub-hosted runners and must not deploy or access production secrets.
- Label capabilities accurately as planned, implemented, tested, blocked or unknown.
- Do not merge a stage until its acceptance criteria and CI checks pass.

## AI agent coordination
- Follow [the shared AI agent coordination protocol](docs/AI_AGENT_COORDINATION.md).
- Before proposing or starting work, inspect the live repository state and read the task register, assignment ledger and relevant architecture/security documents.
- Register every task with a unique ID, exactly one implementation owner, a reviewer, scope, dependencies, acceptance criteria, verification evidence and status.
- ChatGPT and Claude have no permanently exclusive roles. Assign one implementation owner per task based on capability, availability and task requirements; assign an independent reviewer where required. Either agent may coordinate, implement, test, research, document or review when assigned.
- Do not let both agents edit the same branch, shared working directory or overlapping files concurrently. Use a task-specific branch and record the base commit SHA.
- Do not start an unassigned task or duplicate work already in an existing task or Pull Request.
- Require an evidence-based handover listing exact branch/commit SHAs, changed files, tests actually run, CI results, limitations and next action.
- The authoring agent must not be the sole reviewer. Review the actual GitHub diff; CI passing alone is not approval.
- ChatGPT and Claude have equivalent delegated authority to grant task-level technical/review approvals expressly delegated to collaborators. The delegated merge conditions are defined in [the shared AI agent coordination protocol](docs/AI_AGENT_COORDINATION.md#5-standard-github-workflow): exact-head independent approval, successful required CI on that head, authorised scope and no blocking finding or separate Owner gate. This does not grant GitHub permissions; Claude remains read-only and Claude-authored reviews may be relayed by ChatGPT with explicit attribution and a clear notice that the relay is not a formal Claude GitHub review. The Project Owner retains authority over project-wide priorities, architecture, scope changes, reserved acceptance gates, deployment/live activation, remote database operations, paid services/billing, destructive operations and all explicitly Owner-reserved decisions. Never bypass those gates.
- Keep `docs/development/TASK-REGISTER.md`, `AGENT-ASSIGNMENTS.md` and `HANDOVER-LOG.md` reconciled with live GitHub state. These documents do not override GitHub.
