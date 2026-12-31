# OpenJustice AI — Secure Accounts Architecture

Status: design and schema foundation only. Authentication is not deployed and existing endpoints are not yet protected.

## Approved direction

- Passwordless email sign-in using a short-lived, single-use magic link.
- Cloudflare Worker is the trusted server boundary.
- Cloudflare D1 stores account and user-owned records.
- The browser never chooses or submits an authoritative user ID for ownership checks.
- Courtroom Practice and Legal Research remain separate modules. Account integration must preserve both.

## Current baseline findings

- The existing Worker has public research and citation routes.
- The X-OpenJustice-Session header is currently a non-authentication session-affinity hint used by the AI provider. It is not proof of identity and must never be treated as an authenticated session.
- wrangler.jsonc currently has no D1 binding.
- The current CORS helper permits wildcard origins. Cookie-based authentication requires an exact allowlist of production origins and credential-aware CORS.
- No user account, session, or private-history store currently exists.

## Target sign-in flow

1. User submits an email address to the Worker.
2. Worker normalizes and validates it, applies abuse controls, creates a cryptographically random, single-use challenge, and stores only a cryptographic hash of the token.
3. Worker sends a short-lived magic link through a configured transactional email service. Do not reveal whether an email already has an account.
4. User opens the link. Worker validates the hash, expiry, purpose, and unused state, then consumes the challenge atomically.
5. Worker creates a new random session token; only its hash is stored in D1. The raw token is delivered in a Secure, HttpOnly, SameSite=Lax cookie.
6. Authenticated requests resolve the user from the validated server-side session. Ownership always comes from that session, never from a request-body user ID.
7. Logout revokes the server-side session and clears the cookie. Users can revoke other sessions from account security settings in a later milestone.

## Security requirements before production

- Generate tokens with Web Crypto cryptographic randomness; use at least 256 bits of entropy.
- Store only SHA-256 or stronger hashes of challenge and session tokens. Never log raw tokens or magic-link URLs.
- Challenge expiry should be short (recommended 10 minutes), one use only, with bounded attempts and resend throttling.
- Apply abuse limits by email and network signals without storing raw IP addresses in application tables.
- Consume a challenge and create the account/session in a transaction or equivalent atomic operation to prevent replay races.
- Set cookies Secure, HttpOnly, SameSite=Lax, Path=/; use a __Host- cookie name in production and no Domain attribute.
- Enforce exact trusted Origin checks for state-changing browser requests, credentialed CORS for exact deployed origins, and CSRF protection.
- Use prepared D1 statements and enforce user_id in every read, update, and delete query.
- Return generic authentication responses that do not disclose account existence.
- Never expose D1 credentials or email-provider API keys to browser code. Store provider credentials as Worker secrets.
- Define retention, export, account deletion, backups, and legal retention policy before launch.
- Do not put confidential legal facts into analytics or security logs.

## Data model

The first migration creates:
- users: normalized unique email and account state.
- auth_challenges: hashed, expiring, one-time sign-in challenges.
- sessions: hashed session tokens, expiry, revocation.
- research_records: private research entries owned by a user.
- download_records: private download metadata, separate from research text.
- security_audit_events: minimal security events without legal-question content.

Foreign keys cascade user deletion through account-owned data. Download metadata is intentionally separate from research text. Actual downloaded files are not stored by this migration.

## Deployment and provider decisions

- D1 must be created and bound to the Worker before the migration can be applied.
- The transactional email provider and verified sending domain must be selected and configured before sending real magic links.
- Cloudflare Email Service has a documented magic-link example, but its Free plan limits outbound email to verified destination addresses. That is suitable for controlled testing, not a public launch unless the account's sending eligibility is confirmed.
- Resend is another documented Workers option, but it also requires a verified sending domain and a secret API key.
- Do not add provider-specific sending code until the sending domain/provider is ready.
- Do not deploy a partially authenticated system. Existing legal research routes remain unchanged until authentication middleware, account UI, and ownership tests are implemented together.

## Milestones

1. Architecture and schema review (this branch).
2. Create D1 database and bind it to the Worker.
3. Configure transactional email sending and verified sender domain.
4. Implement challenge request/consume, session validation, logout, and security controls.
5. Add account UI and authenticated profile.
6. Add user-scoped research and download history.
7. Test cross-account isolation, token replay, expiry, logout, CSRF, CORS, deletion, and failure cases before production release.
