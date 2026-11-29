# South African Opportunity Platform

An independent South African careers, education and skills-development opportunity platform. Its purpose is to help people discover relevant opportunities through clear, structured, carefully maintained information.

**Project principle:** people control facts, verification, editorial decisions and publication. Software supports the workflow; it does not replace human judgement.

## Current project status

**Phase 1 foundation is merged into `main` and its GitHub Actions validation has passed.** The repository contains a minimal Astro/Cloudflare Workers application, an initial portable D1 schema migration, a provider-isolated published-record read layer, a database health route, and automated checks.

**Stage 4 secure-admin work has started with isolated components only.** A Cloudflare Access JWT verifier (`src/lib/auth/cloudflare-access-jwt.js`) and its local tests are merged into `main`. The verifier is not connected to any route, so it does not yet protect anything. [ADR-0001](docs/adr/0001-cloudflare-access-admin-auth.md) is accepted for isolated implementation and local tests only. An admin identity and audit schema migration is also merged and tested on local D1 only; the role matrix is approved but not enforced. No Access application has been configured, no admin route has been added, no remote D1 migration has been run, and no deployment has been performed.

This is a technical foundation, not a launch-ready platform. A complete authentication flow, role enforcement, private editorial screens, opportunity-entry and verification workflows, public listing/search pages, production database connectivity and deployment have **not** been implemented or approved.

- Initial development budget: **R0.00**.
- Initial repository: GitHub.
- Initial architecture direction: Astro for the web application, Cloudflare Workers for server-side execution, and Cloudflare D1 for the first relational database.
- Public website and private editorial administration are separate interfaces and must share a properly secured backend.
- No AI-dependent workflow and no automatic factual verification or publication.
- No applicant accounts, CV uploads, identity-document collection or application fees in the initial scope.
- No paid services, subscriptions, domains or billable features without explicit approval.

See [Phase 1 technical acceptance specification](docs/PHASE_1_TECHNICAL_ACCEPTANCE_SPEC.md), [Phase 1 implementation](docs/PHASE_1_IMPLEMENTATION.md), [Stage 4 secure admin plan](docs/STAGE_4_SECURE_ADMIN_PLAN.md), [Project charter](docs/PROJECT_CHARTER.md), [Architecture](docs/ARCHITECTURE.md), [Platform feasibility review](docs/PLATFORM_FEASIBILITY_2026-11-09.md), [Editorial workflow](docs/EDITORIAL_WORKFLOW.md), [Security and privacy](docs/SECURITY_AND_PRIVACY.md), [Data portability and backups](docs/DATA_PORTABILITY_AND_BACKUPS.md), and [Roadmap](docs/ROADMAP.md).

## Development coordination

ChatGPT and Claude follow the shared [AI agent coordination protocol](docs/AI_AGENT_COORDINATION.md). The [task register](docs/development/TASK-REGISTER.md), [agent assignment ledger](docs/development/AGENT-ASSIGNMENTS.md) and [handover log](docs/development/HANDOVER-LOG.md) help prevent duplicate implementation and preserve verifiable handovers. GitHub remains the authoritative project record; always recheck live branches, Pull Requests and CI before relying on a recorded status.

## Independence

This is a standalone project. It must not import, copy, depend on, or make changes to the separate `seta-careers-platform` repository or its deployment, database, domain, credentials, workflows or content. Shared public knowledge and independently researched facts are not a software dependency.

## Budget and service policy

The initial budget is R0.00. Prefer genuinely free and open-source options. A free tier is not a guarantee of production reliability or unlimited usage. Document limits, monitor usage and stop rather than automatically upgrading when a limit or payment prompt is reached. Any spending or activation of a paid feature requires explicit user approval.

## Human editorial control

Only a human reviewer may decide whether an opportunity's facts are accurate, whether eligibility information is sufficiently supported, whether an advert is still open, whether a record is suitable for publication, and whether it should be closed or archived. Technical checks may flag conditions for review but must not make those decisions.

## Public repository notice

This repository is currently public. Do not commit passwords, API tokens, private keys, production secrets, personal applicant information, private evidence files or confidential operational data. Public visibility is not a reason to weaken application security or expose future admin data.

## Contributing and changes

Work in small, reviewable increments. Inspect repository guidance before changing code. Keep documentation aligned with tested implementation; clearly label planned, implemented, tested, blocked and unknown capabilities. Do not describe a feature as operational until it has been implemented and validated.
