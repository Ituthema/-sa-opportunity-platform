# Security and Privacy Baseline

## 1. Scope

This is a baseline for design and implementation. It is not a claim of legal compliance, a completed security audit or a substitute for professional legal advice. Review applicable South African law, including POPIA, before launch and before introducing any personal-data processing beyond basic admin operations.

## 2. Data minimisation

The initial platform is an opportunity information service, not an application portal. Do not collect applicant CVs, identity documents, passport details, bank details, health information, demographic profiles, application fees or other sensitive applicant data.

Collect only the minimum information needed to operate the editorial service. Admin account information and security logs must be limited, access-controlled and retained only as necessary.

## 3. Public repository precautions

The repository is currently public. Never commit:

- Passwords, API keys, access tokens or session secrets.
- Private keys, certificates containing private key material or recovery codes.
- Database credentials or production connection strings.
- Real applicant information or private correspondence.
- Private evidence files or confidential internal notes.
- Backup archives containing private operational data.

Use local environment files only when excluded from Git, and provide a safe example file containing placeholders only. Rotate a secret immediately if it is accidentally exposed. Do not assume deleting a committed secret removes it from Git history.

## 4. Admin authentication and authorisation

Admin security must be enforced on the server for every protected request. Do not rely on client-side route guards, hidden navigation or client-supplied identity/role fields.

### Selected direction: Cloudflare Access as the outer identity gate

The current Stage 4 decision is to use Cloudflare Access as the proposed outer identity gate and independently verify the signed `Cf-Access-Jwt-Assertion` header in the application. This choice is limited to the isolated verifier and local tests currently merged; it does **not** mean that an Access application is configured, that any admin route is protected, or that the platform is ready for real administrators.

For the selected Static Assets Worker model:

- Verify the signed assertion using the configured Access team issuer, the exact application audience, RS256, expiry and not-before checks, and the team's published JWKS endpoint.
- Do not rely on `ctx.access` as the production authentication contract. Local Wrangler Access simulation has returned `ctx.access` in cases where Cloudflare documents that the production Static Assets router does not pass it to the user Worker.
- Never use the unsigned `Cf-Access-Authenticated-User-Email` header as proof of identity or as a fallback.
- Treat successful JWT verification as provider authentication only. Resolve the verified issuer plus stable subject to a manually provisioned, active local administrator, then enforce local roles on every protected server-side operation. Email is metadata, not the permanent identity key.
- Fail closed when configuration, assertion, key retrieval, signature or required claims cannot be validated.

The intended initial design is to rely on the Access-managed outer login/session rather than duplicate it with an application password and session system. The application must still check local account activation and authorisation on every protected request. Access session expiry, logout and emergency revocation must be documented and tested before real use; disabling a local admin account must deny that identity at the next protected request but is not a substitute for revoking the Access session itself.

### Browser and application controls required regardless of identity provider

- Server-side least-privilege roles and per-operation permission checks.
- CSRF protection for every state-changing browser request, including origin validation and a robust token or equivalent design; an external identity gate does not remove CSRF risk when browsers attach cookies automatically.
- Secure response headers, HTTPS, appropriately scoped cookies where the application uses them, and no state-changing GET requests.
- Audit events for authentication/security events and editorial changes, with secrets and unnecessary personal data redacted.
- Non-cacheable admin responses and exclusion of admin routes from search indexing and public sitemaps.

Do not add application-managed passwords, password recovery or a second application session layer unless a separate documented decision selects that fallback. If that fallback is selected, it must use maintained password hashing, secure server-side sessions, expiry/revocation, safe recovery and login abuse controls. Never build custom cryptography, store plaintext passwords or weaken a password KDF to fit a CPU limit.

## 5. Application security

Validate all input on the server. Use parameterised SQL. Escape untrusted content when rendering HTML. Restrict public data queries to approved published fields. Apply appropriate security headers and content security policy after testing the application's actual requirements. Keep dependencies maintained and review vulnerabilities.

Do not weaken TLS certificate verification to work around a source or provider connection problem.

## 6. Privacy operations

Before public launch, document what personal information is processed, why it is necessary, where it is stored, who can access it, how long it is retained, how it is protected, and how requests or incidents are handled. Provide a clear privacy notice and contact route appropriate to the actual operating model.

Do not claim POPIA compliance merely because a privacy page exists.

## 7. Backups and incidents

Backups containing private admin or operational data must be stored privately, not in this public repository. Protect downloaded backups on the Android device. Establish a process for access revocation, credential rotation, incident recording and recovery testing.

## 8. Launch gate

Do not put real user data or production admin credentials into the system until authentication, authorisation, CSRF protection, input validation, logging, backup and restore procedures have been implemented and tested.
