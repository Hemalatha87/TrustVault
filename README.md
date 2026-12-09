# TrustVault

TrustVault is a full-stack document storage and sharing application. The React frontend connects to a Node.js/Express API. The API validates uploaded files, encrypts file contents before storing them on local disk, stores metadata and permissions in MongoDB, and enforces access on every protected route.

The project is intended to reduce accidental exposure when sharing documents. It provides owner and recipient access, viewer/downloader permissions, rendered previews, expiring/revocable public links, and access records. These controls reduce risk; they do not prevent an authorized person from copying or capturing content.

## Problem statement

Basic file sharing often gives recipients a direct copy and provides limited control after sharing. TrustVault separates preview access from original-file download, checks ownership and share permission on the server, and records document actions for later review.

## Key features

- Registration, login, profile lookup, logout, and JWT revocation.
- Password hashing with `bcryptjs`.
- Uploads of PDF, DOC, DOCX, JPG/JPEG, and PNG, limited to 10 MB and checked by extension, MIME type, and file signature.
- AES-256-GCM encryption at rest, with a per-file key derived using HKDF-SHA256.
- Private local storage for encrypted originals and encrypted preview renditions.
- Owner/recipient shares with `viewer` or `downloader` access.
- Public share links with random bearer tokens, optional password, expiry, revocation, and rate limiting.
- Rendered, watermarked previews for PDF pages, extracted Word text, and images.
- Legacy `AccessHistory` records plus a SHA-256 chained `AuditEvent` trail.
- React interface with protected routes, theme context, loading/error states, and expiry countdown UI.

## Security architecture

```mermaid
flowchart LR
  UI[React browser] -->|HTTPS in deployment / HTTP in local development| API[Express API]
  API --> Auth[JWT authentication]
  Auth --> ACL[Owner and share permission checks]
  ACL --> DB[(MongoDB metadata and audit chain)]
  ACL --> ENC[Encryption and preview services]
  ENC --> FS[(Private local encrypted files)]
```

### Authentication and authorization workflow

1. Registration validates input and the `User` model hashes the password with bcrypt before saving.
2. Login checks the password hash and returns a signed JWT. The frontend stores it in `localStorage` and Axios adds it as a Bearer token on protected calls.
3. `Backend/middleware/authMiddleware.js` verifies the token, checks the revoked-token collection, loads the user, and sets `req.user`.
4. Document controllers check ownership or an active recipient share. `viewer` shares permit previews; original downloads require owner or `downloader` access.
5. Share management and document deletion are owner-only. The `admin` role can read relevant audit history, but it does not bypass document/share ownership checks. Registration defaults to the `user` role; no admin provisioning API or UI was found.
6. Logout stores a hash of the JWT until its natural expiration. MongoDB TTL removes expired revocation records.

The browser’s `ProtectedRoute` improves navigation but is not an authorization boundary; the backend performs the access checks.

### Encryption and preview workflow

1. Multer buffers one upload in memory (maximum 10 MB); upload middleware checks extension, MIME type, and signature bytes.
2. `Backend/services/encryptionService.js` generates a random 12-byte IV and 32-byte salt, derives a 32-byte key using HKDF-SHA256 and `FILE_ENCRYPTION_KEY`, then encrypts with AES-256-GCM.
3. Ciphertext is written to a generated filename in `Backend/storage/`. MongoDB stores the original filename, owner, MIME type, size, algorithm, IV, salt, and GCM authentication tag. The derived key and master key are not stored in the document record.
4. For preview, `Backend/services/previewService.js` decrypts in memory, renders PDF pages, lays out extracted DOC/DOCX text, or transcodes images into PNG pages. Preview renditions are encrypted at rest using the encryption service.
5. The API applies a dynamic identity/time watermark to a PNG preview and returns that page. It does not return the original file through the preview endpoint.
6. Original download uses a separate authorization path and returns decrypted original bytes only to the owner or a downloader.

This is server-side encryption at rest, not end-to-end encryption. The server processes plaintext in memory when generating previews and downloads.

### Sharing and revocation workflow

- Registered-user sharing requires an existing recipient. Owners choose `viewer` or `downloader` and may supply an expiry.
- Public links are generated from 32 random bytes. The raw bearer token is returned at creation; the database stores its SHA-256 hash. Public links default to a 24-hour expiry if no expiry is supplied and may have a bcrypt-hashed password.
- Public link metadata/access endpoints are rate-limited. Link state and permission are checked on each access. Protected document requests also query current share state instead of relying on the frontend or a cached authorization result.
- Owners can change permission or revoke a share. Preview/download code rechecks access after rendering/decryption and before returning the content.

### Audit trail

`Backend/services/auditService.js` creates `LOGIN`, `UPLOAD`, `SHARE`, `REVOKE`, `VIEW`, and `DOWNLOAD` records. Each event includes actor information, optional document and retained owner IDs, timestamp, sequence, previous hash, and event hash. SHA-256 hashes link each event to the preceding event. A singleton chain-head document and event insert are updated in a MongoDB transaction to serialize writers.

`verifyAuditChain()` checks sequence continuity, event hashes, previous-hash links, and the stored head. The audit API is read-only: document owners and authenticated admins can read a document’s audit history. Audit events are not deleted when the document itself is deleted. Existing `AccessHistory` endpoints remain available for view/download history.

Audit transactions require MongoDB transaction support (replica set or sharded deployment). The repository’s automated tests do not verify transactions against a live MongoDB deployment. SHA-256 chaining detects inconsistencies during verification but is not a keyed signature against a privileged database attacker who can rewrite the chain and its head.

## Technology stack

| Area | Technologies used |
|---|---|
| Frontend | React 18, React Router, Axios, Vite, Tailwind CSS, Lucide React |
| Backend | Node.js, Express 5, Helmet, CORS, dotenv |
| Database | MongoDB with Mongoose |
| Authentication | `jsonwebtoken`, `bcryptjs` |
| Cryptography | Node.js `crypto`: AES-256-GCM, HKDF-SHA256, SHA-256, random bytes |
| Upload and previews | Multer, PDF.js, `word-extractor`, `@napi-rs/canvas`, Sharp, Yauzl |
| Backend tests | Node.js built-in test runner (`node --test`) |
| API collections | Postman JSON collections and request YAML exports |

Declared dependency ranges from the package manifests (these are semver ranges, not exact runtime pins):

| Package | Manifest version |
|---|---:|
| Backend: Express / Mongoose | `^5.3.0` / `^9.13.2` |
| Backend: bcryptjs / jsonwebtoken | `^3.0.3` / `^9.0.3` |
| Backend: Multer / Helmet / CORS / dotenv | `^2.5.0` / `^8.3.0` / `^2.8.6` / `^18.0.10` |
| Backend: PDF.js / Sharp / word-extractor / Yauzl / canvas | `^6.5.438` / `^0.35.6` / `^1.0.4` / `^3.4.0` / `^1.2.1` |
| Frontend: React / React DOM / React Router / Axios | `^18.3.1` / `^18.3.1` / `^7.1.1` / `^1.7.9` |
| Frontend: Tailwind / Lucide React / Vite React plugin | `^3.4.17` / `^0.468.0` / `^4.3.4` |

The frontend manifest uses Vite scripts without listing `vite` as a direct dependency; the inspected lockfile resolves it to `7.3.8`. `package.json` does not declare a Node.js `engines` constraint.

## Project structure

```text
TrustVault/
├── README.md
├── THREATS.md
├── PROMPTS.md
├── Backend/
│   ├── server.js
│   ├── db.js                # standalone helper; server uses config/db.js
│   ├── config/db.js
│   ├── controllers/       # auth, document, sharing, audit
│   ├── middleware/        # auth, upload, rate limit, no-store
│   ├── models/            # User, Document, Share, history, audit, revoked tokens
│   ├── routes/            # auth, documents, sharing, audit
│   ├── services/          # encryption, previews, audit chain
│   ├── test/              # authorization, previews, audit
│   ├── postman/           # Postman JSON collections and request exports
│   ├── storage/           # created at runtime; encrypted files; gitignored
│   └── private-previews/  # created at runtime; preview metadata; gitignored
├── Frontend/
│   ├── src/api/           # Axios API modules
│   ├── src/components/    # shared interface components
│   ├── src/context/       # auth, theme, toast contexts
│   ├── src/pages/         # public and protected pages
│   ├── vite.config.js
│   └── package.json
└── postman/               # request YAML exports and workspace globals
```

## Prerequisites

- Node.js 22 recommended and npm.
- MongoDB with network access configured. For audit writes, use a replica set or sharded cluster with transaction support.
- Postman is optional for manual API requests.

## Installation and setup

Run these commands from the project root in PowerShell. Create local environment files from the example templates, then edit them in a private editor. Do not paste real secrets into chat, logs, or source control.

```powershell
Set-Location .\Backend
Copy-Item .env.example .env
npm install

Set-Location ..\Frontend
Copy-Item .env.example .env
npm install
```

Configure `Backend/.env` with your own MongoDB URI and strong secrets. `Frontend/.env` may set the API base URL; the code defaults to `http://localhost:5000`.

### Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `PORT` | No | Backend port; defaults to `5000`. |
| `NODE_ENV` | No | Present in the example template; no application behavior currently reads it. |
| `MONGO_URI` | Yes | MongoDB connection URI. Must support transactions for audit appends. |
| `MONGODB_USERNAME` | No | Optional placeholder substitution in `MONGO_URI`. |
| `MONGODB_PASSWORD` | No | Optional password placeholder substitution in `MONGO_URI`. |
| `JWT_SECRET` | Yes | Signs and verifies JWTs. |
| `JWT_EXPIRES_IN` | No | JWT lifetime; code defaults to `1d`. |
| `CLIENT_ORIGIN` | No | Comma-separated CORS origin allow-list. |
| `FILE_ENCRYPTION_KEY` | Yes | Persistent 32-byte master key as 64 hex characters or 44-character base64. Losing it prevents decryption of existing files. |
| `VITE_API_BASE_URL` | No | Frontend API base URL; defaults to `http://localhost:5000`. |
| `AUTH_RATE_LIMIT_MAX` | No | Auth attempts per in-memory limiter window; default 20 per 15 minutes. |
| `PUBLIC_LINK_RATE_LIMIT_MAX` | No | Public-link requests per in-memory limiter window; default 60 per 15 minutes. |
| `PREVIEW_RATE_LIMIT_MAX` | No | Preview requests per in-memory limiter window; default 60 per 15 minutes. |

Required variables and baseline examples are in `Backend/.env.example` and `Frontend/.env.example`. `MONGODB_USERNAME`, `MONGODB_PASSWORD`, and the three rate-limit overrides are supported by source code but are not listed in those templates. When `CLIENT_ORIGIN` is absent, the server uses the CORS package defaults rather than an explicit configured origin allow-list; set it deliberately for deployment. Actual `.env` values are intentionally not included here.

## Start the application

Open separate PowerShell terminals from the project root.

Backend:

```powershell
Set-Location .\Backend
npm start
```

Development watch mode:

```powershell
Set-Location .\Backend
npm run dev
```

Frontend:

```powershell
Set-Location .\Frontend
npm run dev
```

Vite is configured for `http://localhost:5173`. The backend health endpoint is `GET http://localhost:5000/api/health`; it reports a healthy response only when the MongoDB connection is active.

## API endpoint overview

Protected routes require `Authorization: Bearer <JWT>` unless marked public. Error statuses depend on validation and resource state; common outcomes include 400, 401, 403, 404, 409, 410, 413, and 429.

### Health and authentication

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/api/health` | Public | API and database status |
| POST | `/api/auth/register` | Public | Register with `fullName`, `email`, `password`, `confirmPassword` |
| POST | `/api/auth/login` | Public | Authenticate and receive JWT |
| GET | `/api/auth/me` | JWT | Current user profile |
| POST | `/api/auth/logout` | JWT | Revoke current token |

### Documents

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/documents/upload` | JWT | Multipart upload in field `file` |
| GET | `/api/documents` | JWT | List caller-owned documents |
| GET | `/api/documents/:id` | JWT + owner/active share | Safe document metadata |
| GET | `/api/documents/:id/preview?page=N` | JWT + owner/active share | Rendered preview page; rate-limited |
| GET | `/api/documents/:id/download` | JWT + owner/downloader | Decrypted original file |
| GET | `/api/documents/:id/history` | JWT + owner | Legacy view/download history |
| DELETE | `/api/documents/:id` | JWT + owner | Delete file, previews, shares, legacy history, and metadata |

### Sharing

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/shares` | JWT + document owner | Share with registered user |
| POST | `/api/shares/link` | JWT + document owner | Create public link |
| GET | `/api/shares/sent` | JWT | List shares created by caller |
| GET | `/api/shares/received` | JWT | List active shares for caller |
| GET | `/api/shares/document/:id/history` | JWT + document owner | Legacy access history |
| PATCH | `/api/shares/:id/permission` | JWT + share owner | Set `viewer` or `downloader` |
| DELETE | `/api/shares/:id` | JWT + share owner | Revoke share/link |
| GET | `/api/shares/link/:token` | Public link token; rate-limited | Safe link metadata |
| POST | `/api/shares/link/:token/access` | Public link token; rate-limited | Preview or permitted download; accepts action, optional password/page/session ID |

### Audit

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/api/audit/me` | JWT | Caller’s audit events and global chain verification |
| GET | `/api/audit/documents/:id` | JWT + document owner or admin | Document audit events and verification result |
| GET | `/api/audit/documents/:id/verify` | JWT + document owner or admin | Verify chain and return event count |

There is no audit write/update/delete HTTP route. The Postman collections currently do not include G5 audit requests.

## Testing

Backend automated tests use Node’s test runner:

```powershell
Set-Location .\Backend
npm test
```

The full suite was run during this final verification on 2026-12-09: **30 passed, 0 failed**. Tests cover authorization, JWT rejection/revocation, preview rendering/encrypted cache/watermarking, public-token hashing, rate limiting, audit actions, audit-chain integrity, audit model mutation guards, and audit-read authorization.

This result does not mean a live MongoDB, browser end-to-end, or two-persisted-account deployment test was run. Authorization and audit-controller tests stub database models; the concurrent audit test uses a transaction test double. A live replica-set transaction and persistence check remains pending.

Frontend scripts in `Frontend/package.json` include `npm run build`; no frontend automated test script is configured. In the inspected Windows environment, the build completed with `npm.cmd run build -- --configLoader runner`; the default Vite config bundler hit a filesystem access error before app compilation.

## Postman testing

Postman JSON collections are included in `Backend/postman/`:

- `TrustVault-Auth.postman_collection.json`
- `TrustVault-Documents.postman_collection.json`
- `TrustVault-Sharing.postman_collection.json`

Additional request YAML exports are under `Backend/postman/TrustVault Authentication API/`, `Backend/postman/TrustVault Documents API/`, and `postman/collections/TrustVault Sharing & Access Management API/`.

Import the JSON collections, set `baseUrl` to `http://localhost:5000`, and run the backend first. Create/login separate users and set their tokens and document/share IDs in the collection variables. Run Auth, then Documents, then Sharing. The requests include examples for viewer denial, downloader success, outsider denial, expired/revoked link behavior, and owner history. Select local files for upload requests. Collection presence or expected status annotations do not prove the requests were run. G5 audit endpoints need manual requests; no audit Postman collection is currently present.

## API Testing & Postman Verification

Postman was used to manually send API requests and verify the returned HTTP response codes. Protected routes were tested with JWT Bearer Token authentication by sending `Authorization: Bearer <JWT>`; no actual tokens, passwords, credentials, or personal test data are included here.

### Manually verified API tests

| Area | Test | Method | Result | Status |
|---|---|---:|---|---|
| Authentication | Health Check | GET | 200 OK | Passed |
| Authentication | Register User | POST | 201 Created | Passed |
| Authentication | Login User | POST | 200 OK | Passed |
| Authentication | Logout User | POST | 200 OK | Passed |
| Authentication security | Protected API request with a logged-out/revoked JWT | — | 401 Unauthorized | Passed |
| Documents | List authenticated user documents | GET | 200 OK | Passed |
| Documents | Upload a valid PDF | — | Successfully uploaded; a document ID was returned | Passed |
| Documents | Download document | GET | 200 OK | Passed |

### Pending manual tests

The following have not been manually verified in Postman:

- Preview Document API
- Share Document API
- Viewer cannot download restriction
- Revoke shared access
- Accessing another user's document (expected 403 Forbidden)
- Other sharing-related API tests

### Test results summary

| Verification type | Result | Notes |
|---|---|---|
| Postman manual API checks | 8 listed checks passed; sharing and preview checks remain pending | Results above reflect manual endpoint and HTTP response verification. |
| Backend automated test suite | 30 passed, 0 failed | Verified separately with `npm.cmd test` in `Backend` on 2026-12-09. These automated tests are not Postman runs and do not complete the pending manual checks. |

## Verified, pending, and known limitations

**Implemented in source:** Auth, document upload/encryption, owner and share-permission document access, public links/password/expiry/revocation, rendered previews, legacy access history, and G5 audit events/hash verification.

**Automated tests run:** The 30 backend tests described above passed in the documented local test run. They rely on mocks for database behavior and do not substitute for deployment testing.

**Pending verification:** MongoDB replica-set transactions and concurrent writes against MongoDB; direct database-driver audit mutation resistance; live two-account Postman scenarios; browser/device behavior; production deployment and HTTPS configuration. Automated tests now cover public-token generation/hash storage and the configured limiter’s 429 path, but they do not mathematically prove resistance to token guessing.

**Known limitations:**

- Original encrypted files and preview ciphertext use local filesystem storage, not cloud object storage.
- The master key is environment-managed; automated key rotation/KMS integration is not present.
- JWT revocation records are stored in MongoDB with TTL expiry. Rate limits use an in-process map and are not shared across server instances.
- JWTs are stored in frontend `localStorage`.
- Public-link access is based on possession of a bearer token and optional password; anonymous visitor session IDs are not verified identities.
- Preview watermarks do not block screenshots or screen recording. Original downloads do not receive a dynamic user-specific watermark.
- Office previews render extracted text and do not preserve full Word formatting.
- No antivirus scanning, MFA, refresh-token rotation, email notifications, scheduled orphan cleanup, or encrypted cloud storage adapter was found in the current source.
- Hash-chain verification detects changes but the chain is not anchored outside MongoDB and does not resist a privileged attacker who can rewrite all events and the chain head.
- A share can be revoked before a later request is authorized, but revocation cannot retract bytes already delivered to a client.
