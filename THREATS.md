# TrustVault Threat Matrix

This matrix maps the requested threat IDs to the current implementation and tests. The IDs (for example, `G1-01`) are documentation traceability labels; the Node test runner uses descriptive test names rather than those IDs. “Passed” below means the named repository test was run with `npm.cmd test` on 2026-12-08 and passed. The tests use mocked database/model behavior unless stated otherwise; they do not establish live MongoDB behavior.

| Threat | Protection | Proof Test |
|---|---|---|
| Guessing document ID | `resolveAuthorizedDocument()` checks document ownership or an active recipient share for each metadata, preview, and download request. The document router applies `protect` to every document route. | **G1-01 — Passed (mock-backed HTTP test):** `Backend/test/documentAuthorization.test.js`, `outsider cannot IDOR private document, preview, download, history, or sent shares`. Also `recipient and admin cannot take owner-only document or share actions`. No live MongoDB accounts were used. |
| Direct download by viewer | `resolveAuthorizedDocument(..., "download")` requires owner access or a share whose permission is `downloader`; public-link access makes the same permission check in `accessShareLink()`. | **G3-01 — Passed (mock-backed HTTP test):** `Backend/test/documentAuthorization.test.js`, `viewer can preview but cannot download`; public-link portion is covered by `public viewer links cannot download`. |
| Access after revocation | Recipient document access queries an active, non-revoked, non-expired share on each request. Link access re-resolves the token through `findValidShareByToken()`. Preview and download paths recheck after rendering/decryption and before recording/serving. | **G2-01 — Passed (mock-backed HTTP tests):** `Backend/test/documentAuthorization.test.js`, `owner revoke immediately invalidates recipient preview and download by old document ID`, `a warmed preview cache cannot bypass a revoked share on the next request`, `revocation during decryption or preview rendering is rechecked before serving`, `public link access is denied immediately after revoke or expiry, including download`, and `revoked and expired public links cannot access preview pages`. |
| Non-owner revokes share | `revokeShare()` compares the share owner ID to `req.user._id`. `deleteDocument()` separately checks document ownership. Admin role does not bypass these owner checks. | **G4-01 — Passed (mock-backed HTTP test):** `Backend/test/documentAuthorization.test.js`, `recipient and admin cannot take owner-only document or share actions`. Owner revocation and the resulting access denial are checked by `owner revoke immediately invalidates recipient preview and download by old document ID`. |
| Audit event modification | `verifyAuditChain()` recomputes SHA-256 event hashes and checks sequence and previous-hash links against the chain head. | **G5-01 — Passed (service test double):** `Backend/test/auditService.test.js`, `detects modified, deleted, and reordered events`. This verifies detection logic against in-memory events, not a tampered live database. |
| Audit deletion or mutation through Mongoose | `AuditEvent` has no HTTP write/update/delete route; its schema marks event fields immutable and rejects common Mongoose update/delete operations. Direct database-driver access is outside these hooks. | **G5-02 — Automated test verified (model-level, no database):** `Backend/test/auditModelProtection.test.js`, `audit model rejects supported Mongoose update and delete operations`, `audit model rejects saving an existing event`, and `audit model rejects changes to immutable event fields`. This does not prove resistance to direct collection/driver writes or every future Mongoose API. |
| Public token guessing | `createShareLink()` generates 32 random bytes (256 bits), stores the SHA-256 hash rather than the raw token, and public link routes use `publicShareLinkLimiter`. | **G1-02 — Automated mechanism tests verified (mock/unit-backed):** `Backend/test/documentAuthorization.test.js`, `public share creation returns a random 32-byte token and stores only its SHA-256 hash`, and `Backend/test/rateLimitMiddleware.test.js`, `public share link limiter returns 429 after its configured request limit`. These verify generation/storage mechanics and limiter behavior, not mathematical resistance to guessing. The limiter is an in-memory per-process map. |

## Implementation references

- Ownership, recipient access, download permission, and per-request rechecks: `Backend/controllers/documentController.js` (`resolveAuthorizedDocument()`, `serveAuthorizedDocument()`, `deleteDocument()`), `Backend/controllers/shareController.js` (`findValidShareByToken()`, `accessShareLink()`, `revokeShare()`), and `Backend/routes/documentRoutes.js` / `shareRoutes.js`.
- Authentication on protected routes: `Backend/middleware/authMiddleware.js` (`protect()`); document and authenticated sharing routers apply it with `router.use()`.
- Public-token generation and hashing: `Backend/controllers/shareController.js` (`createShareLink()`, `hashShareToken()`, `findValidShareByToken()`). Rate limiting: `Backend/middleware/rateLimitMiddleware.js`.
- Audit integrity: `Backend/services/auditService.js` (`hashEvent()`, `recordAuditEvent()`, `verifyAuditChain()`); fields and mutation guards: `Backend/models/AuditEvent.js`; chain head: `Backend/models/AuditChainState.js`.
- Audit authorization: `Backend/controllers/auditController.js` allows a document owner or a caller with role `admin` to read that document’s trail. This admin privilege is scoped to audit reads; it does not grant document or share ownership powers.

## Limits and interpretation

- The backend tests exercise Express handlers but stub database models and cryptographic file operations in authorization tests. The service concurrency test serializes a transaction test double; it is not a live MongoDB transaction test.
- Public links are bearer capabilities: anyone possessing the raw token can try to access the resource until revocation/expiry, subject to an optional password and rate limit.
- The rate limiter is process-local and resets on restart. It is not shared across multiple application instances.
- SHA-256 chaining detects inconsistencies when verified, but it is not a keyed signature. A privileged database attacker who can rewrite all events and the chain head could recompute the chain.
- Revocation is checked immediately before a response is prepared, but cannot retract bytes already sent to a client or eliminate every race after the last check.
- Preview watermarks do not prevent screenshots or screen recording.

## Overall Security Verification Status

- Automated backend suite: 30/30 passed on 2026-12-08.
- Live MongoDB integration: Pending.
- G1-01, G2-01, G3-01, G4-01 and G5-01: Verified through automated tests.
- G1-02 and G5-02: Mechanism-level automated tests added and passed; live database behavior and resistance to privileged driver access remain pending.
- Production deployment security: Not yet verified.
