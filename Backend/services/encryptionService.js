const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STORAGE_DIR = path.resolve(__dirname, "..", "storage");
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const SALT_LENGTH = 32;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const HKDF_INFO = Buffer.from("trustvault-file-encryption-v1", "utf8");

class DocumentIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.name = "DocumentIntegrityError";
    this.statusCode = 422;
  }
}

class DocumentStorageError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = "DocumentStorageError";
    this.statusCode = statusCode;
  }
}

/**
 * Ensures the private encrypted storage directory exists.
 */
function ensureStorageDir() {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}

/**
 * Reads and validates the 32-byte master encryption key from FILE_ENCRYPTION_KEY.
 */
function getMasterKey() {
  const raw = (process.env.FILE_ENCRYPTION_KEY || "").trim();
  if (!raw) {
    throw new Error("FILE_ENCRYPTION_KEY is not defined in environment variables.");
  }

  let keyBuffer;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    keyBuffer = Buffer.from(raw, "hex");
  } else if (/^[A-Za-z0-9+/]{43}=$/.test(raw) || /^[A-Za-z0-9+/]{44}$/.test(raw)) {
    keyBuffer = Buffer.from(raw, "base64");
  } else {
    throw new Error(
      "FILE_ENCRYPTION_KEY must be a valid 32-byte key (64 hex characters or 44-character base64)."
    );
  }

  if (keyBuffer.length !== KEY_LENGTH) {
    throw new Error("FILE_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }

  return keyBuffer;
}

/**
 * Derives a unique 32-byte AES-256 key per document using HKDF-SHA256.
 */
function deriveFileKey(masterKey, salt) {
  return Buffer.from(
    crypto.hkdfSync("sha256", masterKey, salt, HKDF_INFO, KEY_LENGTH)
  );
}

/**
 * Resolves a stored filename inside STORAGE_DIR while preventing path traversal.
 */
function resolveSafeStoragePath(storedName) {
  if (
    !storedName ||
    typeof storedName !== "string" ||
    path.basename(storedName) !== storedName ||
    storedName.includes("..") ||
    storedName.includes("\0")
  ) {
    throw new DocumentStorageError("Invalid storage file reference.", 400);
  }

  const resolved = path.resolve(STORAGE_DIR, storedName);
  if (!resolved.startsWith(STORAGE_DIR + path.sep)) {
    throw new DocumentStorageError("Invalid storage file path.", 400);
  }
  return resolved;
}

/**
 * Encrypts a plaintext buffer with AES-256-GCM and writes ciphertext atomically to disk.
 */
async function encryptAndSaveFile(plainBuffer, { storedNamePrefix = "" } = {}) {
  ensureStorageDir();
  const masterKey = getMasterKey();

  if (!/^[A-Za-z0-9_-]{0,160}$/.test(storedNamePrefix)) {
    throw new DocumentStorageError("Invalid storage filename prefix.", 400);
  }

  const iv = crypto.randomBytes(IV_LENGTH);
  const salt = crypto.randomBytes(SALT_LENGTH);
  const fileKey = deriveFileKey(masterKey, salt);

  const cipher = crypto.createCipheriv(ALGORITHM, fileKey, iv);
  const encryptedBuffer = Buffer.concat([
    cipher.update(plainBuffer),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  const storedName = `${storedNamePrefix}${crypto.randomUUID()}.enc`;
  const finalPath = resolveSafeStoragePath(storedName);
  const tempPath = `${finalPath}.tmp`;

  try {
    await fs.promises.writeFile(tempPath, encryptedBuffer, { mode: 0o600 });
    await fs.promises.rename(tempPath, finalPath);
  } catch (err) {
    await fs.promises.unlink(tempPath).catch(() => {});
    await fs.promises.unlink(finalPath).catch(() => {});
    throw new DocumentStorageError("Failed to store encrypted document.", 500);
  }

  return {
    storedName,
    encryptionAlgorithm: ALGORITHM,
    iv: iv.toString("hex"),
    salt: salt.toString("hex"),
    authenticationTag: authTag.toString("hex"),
  };
}

/**
 * Reads an encrypted file from disk, verifies its GCM authentication tag, and decrypts it.
 */
async function readAndDecryptFile({
  storedName,
  encryptionAlgorithm,
  iv,
  salt,
  authenticationTag,
}) {
  if (encryptionAlgorithm !== ALGORITHM) {
    throw new DocumentIntegrityError("Unsupported encryption algorithm.");
  }

  const filePath = resolveSafeStoragePath(storedName);
  let encryptedBuffer;
  try {
    encryptedBuffer = await fs.promises.readFile(filePath);
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new DocumentStorageError("Encrypted document file is missing.", 404);
    }
    throw new DocumentStorageError("Failed to read encrypted document.", 500);
  }

  const ivBuf = Buffer.from(iv, "hex");
  const saltBuf = Buffer.from(salt, "hex");
  const authTagBuf = Buffer.from(authenticationTag, "hex");

  if (
    ivBuf.length !== IV_LENGTH ||
    saltBuf.length !== SALT_LENGTH ||
    authTagBuf.length !== AUTH_TAG_LENGTH
  ) {
    throw new DocumentIntegrityError("Invalid document encryption metadata.");
  }

  const masterKey = getMasterKey();
  const fileKey = deriveFileKey(masterKey, saltBuf);

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, fileKey, ivBuf);
    decipher.setAuthTag(authTagBuf);
    return Buffer.concat([decipher.update(encryptedBuffer), decipher.final()]);
  } catch (err) {
    throw new DocumentIntegrityError(
      "Document integrity verification failed. The file may be corrupted or tampered with."
    );
  }
}

/**
 * Safely deletes an encrypted file from private storage.
 */
async function deleteStoredFile(storedName) {
  const filePath = resolveSafeStoragePath(storedName);
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if (err.code !== "ENOENT") {
      throw new DocumentStorageError("Failed to delete encrypted document file.", 500);
    }
  }
}

module.exports = {
  STORAGE_DIR,
  getMasterKey,
  encryptAndSaveFile,
  readAndDecryptFile,
  deleteStoredFile,
  DocumentIntegrityError,
  DocumentStorageError,
};
