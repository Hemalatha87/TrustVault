# TrustVault

TrustVault is a security-first document storage and sharing backend built with **Node.js**, **Express 5**, and **MongoDB Atlas**. Uploaded documents are validated by extension, MIME type, and binary file signatures, encrypted in memory with **AES-256-GCM** using per-file **HKDF-SHA256** derived keys, stored privately on disk as ciphertext, and shared via granular recipient permissions or cryptographically random sharing links.

---

## Features Implemented

- **User Authentication & Access Control**
  - Registration (`fullName`, `email`, `password`, `confirmPassword`), login, profile retrieval, and logout with token revocation.
  - Password hashing with `bcryptjs` (12 salt rounds) and stateless JWT access tokens (`jsonwebtoken`).
- **Secure Document Upload & Validation**
  - `multer` memory-buffered uploads capped at **10 MB** per file so unencrypted plaintext never touches disk.
  - Validates file extension, declared MIME type, and actual binary magic-byte signatures for **PDF, DOC, DOCX, JPG, JPEG, and PNG**.
  - Filename sanitization against path traversal and header injection.
- **AES-256-GCM File Encryption & Private Storage**
  - Unique 12-byte random IV and 32-byte random salt per document.
  - Per-file 256-bit keys derived via **HKDF-SHA256** from a 32-byte master key (`FILE_ENCRYPTION_KEY`).
  - Ciphertext stored atomically under random UUID filenames in private `Backend/storage/` (never exposed over Express static routes).
  - Verifies the 16-byte GCM authentication tag on every preview/download to detect tampering or corruption.
- **Document Sharing & Link Management**
  - Share documents with registered users by email with **`viewer`** (preview only) or **`downloader`** (preview + download) permissions.
  - Duplicate active share prevention, permission updates, and owner-only revocation.
  - Cryptographically random sharing links stored strictly as **SHA-256** hashes with configurable expiration, optional `bcryptjs` password protection, and IP-based rate limiting.
- **Access History Auditing**
  - Tracks `view` and `download` events across owners, recipients, and anonymous link visitors (`AccessHistory`), accessible only to the document owner.

---

## Technology Stack

- **Runtime:** Node.js (v22 recommended)
- **Framework:** Express (`^5.3.0`)
- **Database & ODM:** MongoDB Atlas & Mongoose (`^9.13.2`)
- **Authentication & Cryptography:** `jsonwebtoken` (`^9.0.3`), `bcryptjs` (`^3.0.3`), Node.js `crypto` (AES-256-GCM, HKDF-SHA256, SHA-256)
- **File Handling & Middleware:** `multer` (`^2.5.0`), `cors` (`^2.8.6`), `dotenv` (`^18.0.10`)

---

## Project Folder Structure

```text
TrustVault/
├── .gitignore
├── README.md
└── Backend/
    ├── .env.example
    ├── .gitignore
    ├── package.json
    ├── package-lock.json
    ├── server.js
    ├── config/
    │   └── db.js
    ├── controllers/
    │   ├── authController.js
    │   ├── documentController.js
    │   └── shareController.js
    ├── middleware/
    │   ├── authMiddleware.js
    │   ├── rateLimitMiddleware.js
    │   └── uploadMiddleware.js
    ├── models/
    │   ├── AccessHistory.js
    │   ├── Document.js
    │   ├── Share.js
    │   └── User.js
    ├── routes/
    │   ├── authRoutes.js
    │   ├── documentRoutes.js
    │   └── shareRoutes.js
    ├── services/
    │   └── encryptionService.js
    ├── postman/
    │   ├── TrustVault-Auth.postman_collection.json
    │   ├── TrustVault-Documents.postman_collection.json
    │   └── TrustVault-Sharing.postman_collection.json
    └── storage/                 # Created at runtime; gitignored
```

---

## Prerequisites

- **Node.js** v18+ (v22+ recommended) and **npm**
- A **MongoDB Atlas** cluster (or compatible MongoDB instance) with network access configured
- **Postman** (optional, for running the included API test collections)

---

## Installation Instructions

1. Clone the repository and navigate to the `Backend` directory:

   ```bash
   cd Backend
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

---

## Environment Variable Setup

> **Important:** You must create and configure your own local `Backend/.env` file before starting the server. Never commit `.env` files or real credentials to GitHub.

1. Copy the template file:

   ```bash
   cp .env.example .env
   ```

2. Open `Backend/.env` and configure every variable:

   | Variable | Description |
   | --- | --- |
   | `PORT` | HTTP port for the Express server (default `5000`) |
   | `NODE_ENV` | Environment mode (`development` or `production`) |
   | `MONGO_URI` | MongoDB Atlas connection string (`mongodb+srv://...`) |
   | `JWT_SECRET` | Strong random secret used to sign/verify JWTs |
   | `JWT_EXPIRES_IN` | JWT expiration window (e.g., `1d`, `7d`) |
   | `CLIENT_ORIGIN` | Allowed CORS origin(s), comma-separated (e.g., `http://localhost:5173`) |
   | `FILE_ENCRYPTION_KEY` | Persistent 32-byte master key (64 hex chars or 44-char base64) |

3. Generate strong random keys for `JWT_SECRET` and `FILE_ENCRYPTION_KEY`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Back up `FILE_ENCRYPTION_KEY` securely—losing it makes previously encrypted documents unrecoverable.

---

## Backend Startup Instructions

From inside the `Backend` directory:

- **Standard start:**

  ```bash
  npm start
  ```

- **Watch mode (auto-restart on file changes):**

  ```bash
  npm run dev
  ```

Verify the server and MongoDB Atlas connection by requesting:

```text
GET http://localhost:5000/api/health
```

Expected response (`200 OK`):

```json
{
  "status": "ok",
  "service": "TrustVault API",
  "database": "connected",
  "uptime": 2,
  "timestamp": "2026-12-06T00:00:00.000Z"
}
```

---

## API Endpoints

### Health

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Check API and MongoDB Atlas connectivity |

### Authentication (`/api/auth`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new user (`fullName`, `email`, `password`, `confirmPassword`) |
| `POST` | `/api/auth/login` | Public | Authenticate user and receive a JWT access token |
| `GET` | `/api/auth/me` | Bearer JWT | Retrieve authenticated user profile |
| `POST` | `/api/auth/logout` | Bearer JWT | Revoke current JWT access token |

### Documents (`/api/documents`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/documents/upload` | Bearer JWT | Upload (`file` form-data), validate, and encrypt a document |
| `GET` | `/api/documents` | Bearer JWT | List documents owned by the authenticated user |
| `GET` | `/api/documents/:id/preview` | Bearer JWT | Decrypt and preview owned or shared (`viewer`/`downloader`) file inline |
| `GET` | `/api/documents/:id/download` | Bearer JWT | Decrypt and download owned or `downloader`-shared file |
| `GET` | `/api/documents/:id/history` | Bearer JWT | View access history (`owner` only) |
| `DELETE` | `/api/documents/:id` | Bearer JWT | Delete encrypted file, shares, history, and metadata (`owner` only) |

### Sharing & Access Management (`/api/shares`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/shares` | Bearer JWT | Share owned document with a registered user (`viewer` or `downloader`) |
| `POST` | `/api/shares/link` | Bearer JWT | Generate an expiring, optionally password-protected sharing link |
| `GET` | `/api/shares/sent` | Bearer JWT | List shares created by the authenticated user |
| `GET` | `/api/shares/received` | Bearer JWT | List active shares received by the authenticated user |
| `GET` | `/api/shares/document/:id/history` | Bearer JWT | View access history for an owned document |
| `PATCH` | `/api/shares/:id/permission` | Bearer JWT | Update recipient or link permission (`viewer` / `downloader`) |
| `DELETE` | `/api/shares/:id` | Bearer JWT | Revoke user share or sharing link (`owner` only) |
| `GET` | `/api/shares/link/:token` | Public (Rate-limited) | Retrieve safe metadata for an active sharing link |
| `POST` | `/api/shares/link/:token/access` | Public (Rate-limited) | Validate link, password, and permission, then decrypt & serve |

---

## Postman Testing Instructions

Three Postman Collection v2.1 files are included in `Backend/postman/`:

1. `Backend/postman/TrustVault-Auth.postman_collection.json`
2. `Backend/postman/TrustVault-Documents.postman_collection.json`
3. `Backend/postman/TrustVault-Sharing.postman_collection.json`

To run them in Postman:

1. Start the backend server (`npm start` in `Backend`).
2. In Postman, click **Import** and select the three `.postman_collection.json` files.
3. Verify each collection's `baseUrl` variable is set to `http://localhost:5000`.
4. Run **Auth** first to register/log in users and capture JWT tokens, then copy tokens/IDs into the **Documents** and **Sharing** collection variables (`userAToken`, `userBToken`, `ownerToken`, `recipientToken`, `outsiderToken`, `documentId`, etc.) and select sample files for upload requests.

---

## Security Features

- **No Plaintext on Disk:** Multer buffers uploads in memory (max 10 MB) and only AES-256-GCM ciphertext is written to `Backend/storage/`.
- **Key Isolation:** Per-file keys are derived via HKDF-SHA256 from `FILE_ENCRYPTION_KEY`; encryption keys are never stored in MongoDB or returned by APIs.
- **Tamper Detection:** GCM authentication tags (`16` bytes) are verified before returning decrypted bytes.
- **File Signature Verification:** Magic-byte validation rejects disguised executables or mismatched file types.
- **Hashed Sharing Tokens & Link Passwords:** Sharing link tokens are stored only as SHA-256 hashes; optional link passwords use `bcryptjs`.
- **IDOR & Permission Enforcement:** `ObjectId` validation, strict ownership checks, non-bypassable `viewer` vs. `downloader` checks, and sanitized `Content-Disposition` filenames.
- **Public Link Rate Limiting:** Sliding-window rate limiting protects public link endpoints against brute-force and abuse.

---

## Future Development Scope

- Frontend web application (React + Vite) integrated with the TrustVault API
- Encrypted cloud object storage adapter (Google Cloud Storage / AWS S3)
- Redis-backed distributed rate limiting and JWT revocation store
- Email notifications for document sharing and revocation events
- Refresh token rotation and multi-factor authentication (MFA)
