# Architecture Direction

## Status

This document records the approved initial architecture direction, not a claim that infrastructure has been provisioned or application code has been implemented.

## 1. Initial architecture

- **Web application:** Astro, with server-rendered pages for public opportunity detail pages and the admin interface.
- **Server runtime and deployment target:** Cloudflare Workers.
- **Initial relational database:** Cloudflare D1 (SQLite-compatible).
- **Source control:** this independent GitHub repository.
- **Initial hosting address:** a provider-supplied subdomain if available at no cost. Do not buy a custom domain during the R0.00 phase.
- **File storage:** none initially. Store source URLs and evidence metadata rather than uploading advert files. Reassess storage only when a demonstrated need exists.

The exact Astro adapter, deployment configuration, D1 binding and build process must be confirmed against current provider documentation during implementation. Do not assume a dashboard setting or command is available without checking it.

## 2. Public and admin separation

The public site and admin workspace are two distinct interfaces of the same platform and data system.

Public routes expose only approved public content. Admin routes must be protected by server-side authentication and authorisation. Hiding an admin link in the browser is not security. Every sensitive read and write must be checked on the server.

The initial admin is for the owner and any explicitly authorised editors. Use least privilege. Do not introduce public user registration or applicant accounts in the first release.

## 3. Initial logical data domains

The relational model should be designed around stable IDs and explicit relationships. Likely domains include:

- Opportunities and opportunity categories.
- Organisations and institution directory entries.
- Official source records and source URLs.
- Evidence references and human verification events.
- Editorial reviews and publication decisions.
- Admin users, roles and authentication events.
- Audit history and record-change history.
- Guides, categories, redirects and SEO metadata.

A published opportunity should retain its source history and review history. Closing-date changes, corrections, closure decisions and archival decisions should be traceable.

## 4. Editorial states

The initial workflow should support at least:

- Draft
- Awaiting verification
- Verified
- Awaiting editorial approval
- Approved
- Published
- Closed
- Archived
- Rejected

Verification and editorial approval are separate human decisions. A record must not become public merely because technical validation passes. A published record can be changed or unpublished only through an authorised, auditable human action.

## 5. Data access and migration

Keep application business rules separate from provider-specific database and hosting details. Use a clear data-access layer, documented SQL migrations, stable identifiers, explicit foreign keys and portable export formats.

D1 is SQLite-compatible, not PostgreSQL. A later move to PostgreSQL is a real data and SQL migration, not a connection-string change. Avoid relying unnecessarily on provider-specific SQL features. Document unavoidable differences and write export/import tooling before a migration becomes urgent.

The future hosting/database choice is deliberately undecided. Potential future options may include a PostgreSQL-backed application stack, but no migration or paid service is approved by this document.

## 6. Security boundaries

- Keep secrets out of source control and browser bundles.
- The selected Stage 4 direction uses Cloudflare Access as the proposed outer identity gate and verifies the signed `Cf-Access-Jwt-Assertion` inside the application for the Static Assets Worker model. Do not depend on `ctx.access` for production authentication in this configuration, and never trust the unsigned `Cf-Access-Authenticated-User-Email` header.
- A valid Access JWT establishes provider identity only. The application must map the verified issuer plus stable subject to a manually provisioned, active local admin identity and enforce provider-neutral roles on every protected server-side operation. Email is metadata, not the permanent identity key.
- The current verifier is isolated and not wired to routes. No complete authentication, local identity mapping, roles, sessions, CSRF controls or audit implementation exists yet. This architecture direction is not a claim that admin access is currently protected.
- The intended initial approach relies on the Access-managed outer login/session; do not add application-managed passwords or a duplicate app session layer unless a separate decision selects that fallback. Access logout, expiry and emergency revocation must be documented and tested. Local account deactivation must be checked on every protected request.
- Protect all state-changing browser requests against CSRF using origin validation and a robust token or equivalent design. External authentication does not remove CSRF risk.
- Use secure transport and appropriate response/cookie headers where applicable; keep admin responses out of shared caches and exclude admin routes from indexing and public sitemaps.
- Validate input on the server and use parameterised database queries.
- Record security-relevant admin actions without logging credentials, raw tokens or unnecessary personal data.
- Keep public queries restricted to published records and approved public fields.

If Access proves unavailable or unsuitable, evaluate application-managed authentication as a separate architecture decision. That fallback requires maintained password hashing, secure server-side sessions, expiry/revocation, safe recovery and abuse controls; never use plaintext passwords or weaken cryptographic parameters.

Security implementation must be tested before real editorial records or credentials are entered.

## 7. Free-tier and reliability caveat

Cloudflare free-tier products have quotas and conditions that can change. Free service does not guarantee production-grade uptime, support or unlimited traffic. Before deployment, record the then-current Workers and D1 limits, payment requirements, overage behaviour and account-specific restrictions. Configure monitoring and safe failure behaviour. Never enable paid usage automatically.

## 8. Not in the initial architecture

- AI or LLM services.
- Automated scraping or automated factual extraction.
- Automated verification or eligibility decisions.
- Automatic publication or automatic closure.
- Applicant accounts, CV uploads or ID-document uploads.
- Paid storage or third-party paid integrations.
- A custom paid domain.
- Ad network integration or active advertising.

These exclusions may be reconsidered only through an explicit, documented decision that does not violate the permanent human-control and budget principles.
