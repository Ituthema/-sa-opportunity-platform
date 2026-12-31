# SAOP MCP OAuth Integration — Architecture and Implementation Plan

**Task:** `MCP-OAUTH-INTEGRATION`  
**Tracking:** [Issue #114](https://github.com/Ituthema/-sa-opportunity-platform/issues/114)  
**Implementation branch:** `security/mcp-oauth-integration`  
**Base:** `main@22bbb8aefc5c6c78b908470691c98b4a88f729d6`  
**Status:** Architecture preparation; no OAuth code deployed.

## 1. Verified starting state

- `saop-mcp-oauth` is a separately created Cloudflare Worker, currently running the Hello World starter.
- The Worker has the KV namespace binding `OAUTH_KV` connected to the namespace `SAOP MCP OAuth Provider Storage`.
- `saop-ruleset-admin-mcp` is the existing read-only MCP Worker and must remain operational and unchanged until a reviewed replacement/integration is ready.
- The existing GitHub App is the service identity used by the MCP backend to access the fixed repository. It is not the human OAuth identity provider.
- A separate GitHub OAuth App is required for human sign-in. Its callback URL must not be registered until the deployed authorization Worker callback has been verified.
- No OAuth callback has been registered, and no OAuth server code has been deployed.

## 2. Recommended architecture

Use Cloudflare's maintained `@cloudflare/workers-oauth-provider` package (current upstream release observed during preparation: 1.5.0) and its split-worker architecture.

### Authorization Worker — `saop-mcp-oauth`

Responsibilities:
- Act as OAuth authorization server and canonical issuer.
- Publish authorization-server and client-registration metadata supported by the library.
- Accept Client ID Metadata Documents and/or Dynamic Client Registration as required by the supported ChatGPT client flow.
- Authenticate the human user through the dedicated GitHub OAuth App.
- Validate upstream OAuth state and PKCE, bind the browser to the MCP client's consent request, and show a safe consent screen.
- Issue audience-bound, short-lived access tokens and rotating refresh tokens.
- Persist OAuth state in the existing `OAUTH_KV` binding.
- Expose a `WorkerEntrypoint` validation method for the resource Worker through a private Cloudflare Service Binding.

### MCP Resource Worker — existing `saop-ruleset-admin-mcp`

Responsibilities:
- Remain the MCP endpoint and retain its existing GitHub App-based backend access.
- Validate every ChatGPT bearer token using `OAuthResourceServer` and a private Service Binding to `saop-mcp-oauth`.
- Enforce the exact resource audience and the `mcp:read` scope before any tool executes.
- Expose only the existing read-only tools: list repository rulesets, get a repository ruleset, and verify the main ruleset remains unchanged.
- Never add create/update/delete ruleset tools as part of this OAuth task.

The authorization Worker must not receive the GitHub App private key or installation token. The resource Worker must not receive the GitHub OAuth client secret.

## 3. Scope and privilege model

- Resource identifier: the canonical MCP endpoint URL, to be pinned in configuration and tests before OAuth registration.
- Allowed repository: `Ituthema/-sa-opportunity-platform` only.
- Minimum MCP scope: `mcp:read`.
- Refresh support: `offline_access`, granted only with explicit consent.
- No `mcp:write` scope.
- No production ruleset, `main` branch, repository settings, branch protection, collaborator permissions, secrets, deployments, D1 or other database mutations.
- No bypass of Cloudflare or GitHub security controls.

## 4. Security requirements

1. Use the maintained Cloudflare OAuth Provider implementation; do not hand-roll OAuth token, discovery, registration or refresh-token protocol handling.
2. Require authorization-code flow with PKCE S256 for public clients.
3. Validate upstream GitHub OAuth state and the provider's browser-bound consent/CSRF protections.
4. Consent UI must display client identity, redirect host and requested scopes; safely escape all client-controlled text and support denial.
5. Bind issued tokens to the exact resource audience; reject wrong issuer, audience, expiry, token signature/record or missing scope.
6. Rotate refresh tokens and verify replay/reuse handling.
7. Keep access tokens, refresh tokens, GitHub OAuth client secret and GitHub App credentials out of source control, chat and logs.
8. Use Cloudflare encrypted secrets for upstream GitHub OAuth credentials; use KV only for provider-managed OAuth state and token records.
9. Use a private Service Binding for token validation; do not expose a public token-validation endpoint.
10. Rate-limit and safely handle callback failures, malformed requests and authorization errors.
11. Add tests for PKCE/state, consent approval/denial, invalid callback, token expiry, refresh rotation/reuse, audience mismatch, scope enforcement and unauthenticated MCP access.
12. Document deployment and rollback. Do not register the GitHub OAuth callback until the deployed callback endpoint is independently verified.

## 5. Implementation sequence

1. Inspect the upstream 1.x split-worker example and pin a tested package version.
2. Add a reproducible Worker source/build layout and lockfile using Node 24 or newer.
3. Implement the authorization Worker, GitHub upstream sign-in and consent page.
4. Implement the MCP resource-server adapter and service-binding validation while preserving the exact read-only tool inventory.
5. Add automated unit/integration tests and static checks.
6. Deploy the authorization Worker to a non-production workers.dev endpoint only after code review and test evidence.
7. Verify discovery, callback route, authorization, token issuance/refresh and protected-resource challenge.
8. Only then register the exact GitHub OAuth App callback URL and configure encrypted secrets.
9. Independently review the exact final source and deployed configuration before connecting ChatGPT.
10. Update the existing MCP Worker only through a reviewed, tested change with a rollback path.

## 6. Build and deployment constraint

The earlier local environment check found Node.js 22.16.0, while the upstream package's current development instructions specify Node 24 or newer. The npm registry request also timed out in that environment. Therefore the package has not yet been installed or bundled locally. Do not paste an unbundled import into the Cloudflare dashboard editor and assume it will deploy. Use a verified Node 24 build path (for example, a repository-backed Cloudflare Workers Build or a verified CI build) and retain the generated lockfile and test evidence.

## 7. Acceptance evidence

- Exact base and final commit SHAs.
- Package version and committed lockfile.
- Build/test output from Node 24+.
- Source review of both Workers and configuration.
- Proof that the authorization Worker callback and discovery metadata resolve correctly.
- Automated tests proving read-only scope enforcement and correct resource audience.
- Verification that the existing GitHub ruleset tools remain read-only and restricted to the fixed repository.
- Independent reviewer verdict on the exact final PR head.
- Rollback instructions and confirmation that no production resources were changed.

## 8. Explicit non-goals

This task does not activate repository rulesets, administer GitHub rulesets, modify branch protection, deploy the SA Opportunity Platform application, operate on D1, enable paid Cloudflare services, or register an unverified OAuth callback.
