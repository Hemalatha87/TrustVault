const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "document-authorization-test-secret";

const Document = require("../models/Document");
const Share = require("../models/Share");
const User = require("../models/User");
const AccessHistory = require("../models/AccessHistory");
const RevokedToken = require("../models/RevokedToken");
const encryptionService = require("../services/encryptionService");
const previewService = require("../services/previewService");
const auditEvents = [];
require("../services/auditService").recordAuditEvent = async (event) => {
  auditEvents.push(event);
  return event;
};

const documentId = new mongoose.Types.ObjectId().toString();
const ownerId = new mongoose.Types.ObjectId().toString();
const viewerId = new mongoose.Types.ObjectId().toString();
const downloaderId = new mongoose.Types.ObjectId().toString();
const outsiderId = new mongoose.Types.ObjectId().toString();
const adminId = new mongoose.Types.ObjectId().toString();
const shareId = new mongoose.Types.ObjectId();
let permission = "viewer";
let revoked = false;
let expired = false;
let revokeOnDecrypt = false;
let revokeOnPreview = false;
let previewCalls = 0;
let lastCreatedShareFields;
const revokedTokenHashes = new Set();
let server;
let baseUrl;

const document = {
  _id: new mongoose.Types.ObjectId(documentId),
  owner: new mongoose.Types.ObjectId(ownerId),
  originalName: "fixture.pdf",
  storedName: "encrypted-fixture",
  mimeType: "application/pdf",
  encryptionAlgorithm: "AES-256-GCM",
  iv: "iv",
  salt: "salt",
  authenticationTag: "tag",
};

Document.findById = async () => document;
Document.find = (filter) => ({
  sort() { return this; },
  select() { return this; },
  then(resolve, reject) { return Promise.resolve(String(filter.owner) === ownerId ? [document] : []).then(resolve, reject); },
});
Share.findOne = (query) => {
  const share = query.shareTokenHash
    ? {
        _id: new mongoose.Types.ObjectId(),
        permission,
        isRevoked: revoked,
        expiresAt: expired ? new Date(Date.now() - 1000) : null,
        hasPassword: false,
        document,
      }
    : [viewerId, downloaderId].includes(String(query.recipient)) && !revoked && !expired && !ownedShare?.isRevoked && query.isRevoked === false
      ? { _id: new mongoose.Types.ObjectId(), permission }
      : null;

  return {
    populate() { return this; },
    select() { return this; },
    then(resolve, reject) { return Promise.resolve(share).then(resolve, reject); },
  };
};
const ownedShare = {
  _id: shareId,
  owner: new mongoose.Types.ObjectId(ownerId),
  document: new mongoose.Types.ObjectId(documentId),
  permission: "viewer",
  isRevoked: false,
  save: async () => {},
};
Share.findById = async () => ownedShare;
Share.find = (filter) => ({
  sort() { return this; },
  populate() { return this; },
  then(resolve, reject) {
    return Promise.resolve(String(filter.owner) === ownerId ? [ownedShare] : []).then(resolve, reject);
  },
});
User.findById = () => ({ select: async () => ({
  _id: currentUserId,
  email: currentUserId === viewerId ? "viewer@example.test" : "owner@example.test",
  role: currentUserId === adminId ? "admin" : "user",
}) });
let currentUserId;
const recipientUser = { _id: new mongoose.Types.ObjectId(), email: "recipient@example.test", fullName: "Recipient", role: "user" };
User.findOne = (filter) => {
  if (filter.email === recipientUser.email) return Promise.resolve(recipientUser);
  return { select: async () => ({
    _id: new mongoose.Types.ObjectId(ownerId),
    email: filter.email,
    role: "user",
    comparePassword: async () => true,
  }) };
};
Document.create = async (fields) => ({
  ...fields,
  _id: new mongoose.Types.ObjectId(),
  deleteOne: async () => {},
});
encryptionService.encryptAndSaveFile = async () => ({
  storedName: "fixture-encrypted",
  encryptionAlgorithm: "aes-256-gcm",
  iv: "iv",
  salt: "salt",
  authenticationTag: "tag",
});
Share.create = async (fields) => {
  lastCreatedShareFields = fields;
  return {
    ...fields,
    _id: new mongoose.Types.ObjectId(),
    populate: async () => {},
  };
};
AccessHistory.create = async () => ({});
RevokedToken.exists = async ({ tokenHash }) =>
  revokedTokenHashes.has(tokenHash) ? { tokenHash } : null;
RevokedToken.updateOne = async ({ tokenHash }) => {
  revokedTokenHashes.add(tokenHash);
  return { acknowledged: true, upsertedCount: 1 };
};
encryptionService.readAndDecryptFile = async () => {
  if (revokeOnDecrypt) revoked = true;
  return Buffer.from("fixture document bytes");
};
previewService.getDocumentPreviewPage = async ({ pageNumber = 1 }) => {
  previewCalls += 1;
  if (revokeOnPreview) revoked = true;
  return { buffer: Buffer.from(`generated preview page ${pageNumber}`), pageCount: 3, pageNumber };
};
previewService.applyDynamicWatermark = async (buffer, identity, timestamp) =>
  Buffer.from(`${buffer.toString()} | CONFIDENTIAL – TRUSTVAULT | ${identity} | ${timestamp}`);

const { app } = require("../server");

function tokenFor(userId) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: "5m" });
}

async function request(userId, path, headers = {}) {
  currentUserId = userId;
  return fetch(`${baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${tokenFor(userId)}`, ...headers },
  });
}

async function apiRequest(userId, path, method, body) {
  currentUserId = userId;
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${tokenFor(userId)}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("viewer can preview but cannot download", async () => {
  permission = "viewer";
  revoked = false;
  const preview = await request(viewerId, `/api/documents/${documentId}/preview`);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("content-type"), "image/png");
  const previewBody = await preview.text();
  assert.match(previewBody, /generated preview page 1/);
  assert.match(previewBody, /CONFIDENTIAL – TRUSTVAULT/);
  assert.match(previewBody, /viewer@example\.test/);
  assert.match(previewBody, /T.*Z/);
  assert.doesNotMatch(previewBody, /fixture document bytes/);
  assert.match(preview.headers.get("cache-control"), /no-store/);
  assert.equal((await request(viewerId, `/api/documents/${documentId}/download`)).status, 403);
  assert.deepEqual(auditEvents.filter((event) => event.actorId === viewerId).map((event) => event.action), ["VIEW"]);
});

test("successful login, upload, and share actions append their G5 audit events", async () => {
  const starting = auditEvents.length;
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "owner@example.test", password: "valid-password" }),
  });
  assert.equal(login.status, 200);

  currentUserId = ownerId;
  const form = new FormData();
  form.append("file", new Blob(["%PDF-1.4"], { type: "application/pdf" }), "fixture.pdf");
  const upload = await fetch(`${baseUrl}/api/documents/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenFor(ownerId)}` },
    body: form,
  });
  assert.equal(upload.status, 201);

  const share = await apiRequest(ownerId, "/api/shares", "POST", {
    documentId,
    recipientEmail: recipientUser.email,
    permission: "viewer",
  });
  assert.equal(share.status, 201);
  assert.deepEqual(auditEvents.slice(starting).map((event) => event.action), ["LOGIN", "UPLOAD", "SHARE"]);
});

test("outsider cannot IDOR private document, preview, download, history, or sent shares", async () => {
  const startCount = auditEvents.length;
  assert.equal((await request(outsiderId, `/api/documents/${documentId}`)).status, 403);
  assert.equal((await request(outsiderId, `/api/documents/${documentId}/preview`)).status, 403);
  assert.equal((await request(outsiderId, `/api/documents/${documentId}/download`)).status, 403);
  assert.equal((await request(outsiderId, `/api/documents/${documentId}/history`)).status, 403);
  const ownedDocuments = await request(outsiderId, "/api/documents");
  assert.equal(ownedDocuments.status, 200);
  assert.equal((await ownedDocuments.json()).count, 0);
  const sentShares = await request(outsiderId, "/api/shares/sent");
  assert.equal(sentShares.status, 200);
  assert.equal((await sentShares.json()).count, 0);
  const receivedShares = await request(outsiderId, "/api/shares/received");
  assert.equal(receivedShares.status, 200);
  assert.equal((await receivedShares.json()).count, 0);
  assert.equal(auditEvents.length, startCount, "denied attempts add no successful-action audit events");
});

test("recipient and admin cannot take owner-only document or share actions", async () => {
  assert.equal((await apiRequest(viewerId, `/api/shares`, "POST", {
    documentId,
    recipientEmail: "new-recipient@example.test",
    permission: "viewer",
  })).status, 403);
  assert.equal((await apiRequest(viewerId, `/api/shares/${shareId}/permission`, "PATCH", { permission: "downloader" })).status, 403);
  assert.equal((await apiRequest(viewerId, `/api/shares/${shareId}`, "DELETE")).status, 403);
  assert.equal((await apiRequest(viewerId, `/api/documents/${documentId}`, "DELETE")).status, 403);
  assert.equal((await apiRequest(adminId, `/api/documents/${documentId}`, "DELETE")).status, 403);
  assert.equal((await apiRequest(adminId, `/api/shares/${shareId}`, "DELETE")).status, 403);
});

test("owner revoke immediately invalidates recipient preview and download by old document ID", async () => {
  ownedShare.isRevoked = false;
  const response = await apiRequest(ownerId, `/api/shares/${shareId}`, "DELETE");
  assert.equal(response.status, 200);
  assert.equal(ownedShare.isRevoked, true);
  assert.equal(auditEvents.at(-1).action, "REVOKE");
  assert.equal((await request(viewerId, `/api/documents/${documentId}/preview`)).status, 403);
  assert.equal((await request(viewerId, `/api/documents/${documentId}/download`)).status, 403);
  assert.equal((await apiRequest(viewerId, `/api/shares/${shareId}/permission`, "PATCH", { permission: "downloader" })).status, 403);
  ownedShare.isRevoked = false;
});

test("downloader and owner can download", async () => {
  permission = "downloader";
  const downloaderResponse = await request(downloaderId, `/api/documents/${documentId}/download`);
  const ownerResponse = await request(ownerId, `/api/documents/${documentId}/download`);
  assert.equal(downloaderResponse.status, 200);
  assert.equal(ownerResponse.status, 200);
  assert.equal(await downloaderResponse.text(), "fixture document bytes");
  assert.equal(await ownerResponse.text(), "fixture document bytes");
});

test("revoked shares deny downloads", async () => {
  permission = "downloader";
  revoked = true;
  assert.equal((await request(viewerId, `/api/documents/${documentId}/download`)).status, 403);
  assert.equal((await request(viewerId, `/api/documents/${documentId}/preview`)).status, 403);
  revoked = false;
  expired = true;
  assert.equal((await request(viewerId, `/api/documents/${documentId}/preview`)).status, 403);
  expired = false;
});

test("a warmed preview cache cannot bypass a revoked share on the next request", async () => {
  permission = "viewer";
  revoked = false;
  const before = previewCalls;
  assert.equal((await request(viewerId, `/api/documents/${documentId}/preview`)).status, 200);
  assert.equal(previewCalls, before + 1);
  revoked = true;
  assert.equal((await request(viewerId, `/api/documents/${documentId}/preview`)).status, 403);
  assert.equal(previewCalls, before + 1, "authorization rejects before preview cache/service lookup");
  revoked = false;
});

test("all protected resource families reject a missing bearer token", async () => {
  for (const path of [
    `/api/documents/${documentId}`,
    `/api/documents/${documentId}/preview`,
    `/api/documents/${documentId}/download`,
    "/api/shares/sent",
    "/api/audit/me",
    `/api/audit/documents/${documentId}`,
  ]) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 401, path);
  }
});

test("revocation during decryption or preview rendering is rechecked before serving", async () => {
  permission = "downloader";
  revoked = false;
  const auditCount = auditEvents.length;
  revokeOnDecrypt = true;
  assert.equal((await request(downloaderId, `/api/documents/${documentId}/download`)).status, 403);
  assert.equal(auditEvents.length, auditCount);

  revoked = false;
  revokeOnDecrypt = false;
  revokeOnPreview = true;
  assert.equal((await request(downloaderId, `/api/documents/${documentId}/preview`)).status, 403);
  assert.equal(auditEvents.length, auditCount);
  revoked = false;
  revokeOnPreview = false;
});

test("public viewer links cannot download", async () => {
  permission = "viewer";
  revoked = false;
  const response = await fetch(`${baseUrl}/api/shares/link/${"a".repeat(64)}/access`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download" }),
  });
  assert.equal(response.status, 403);

  const previewResponse = await fetch(`${baseUrl}/api/shares/link/${"a".repeat(64)}/access`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "view", page: 1, sessionId: "123e4567-e89b-42d3-a456-426614174000" }),
  });
  assert.equal(previewResponse.status, 200);
  assert.equal(previewResponse.headers.get("content-type"), "image/png");
  const publicPreviewBody = await previewResponse.text();
  assert.match(publicPreviewBody, /generated preview page 1/);
  assert.match(publicPreviewBody, /Public session 123e4567-e89b-42d3-a456-426614174000/);
  assert.match(publicPreviewBody, /CONFIDENTIAL – TRUSTVAULT/);
  assert.doesNotMatch(publicPreviewBody, new RegExp("a".repeat(64)));
});

test("public share creation returns a random 32-byte token and stores only its SHA-256 hash", async () => {
  lastCreatedShareFields = null;
  const response = await apiRequest(ownerId, "/api/shares/link", "POST", {
    documentId,
    permission: "viewer",
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.token, /^[0-9a-f]{64}$/);
  assert.equal(Buffer.from(body.token, "hex").length, 32);
  assert.equal(
    lastCreatedShareFields.shareTokenHash,
    crypto.createHash("sha256").update(body.token).digest("hex")
  );
  assert.notEqual(lastCreatedShareFields.shareTokenHash, body.token);
  assert.equal(Object.hasOwn(lastCreatedShareFields, "token"), false);
});

test("public link access is denied immediately after revoke or expiry, including download", async () => {
  permission = "downloader";
  revoked = false;
  expired = false;
  const url = `/api/shares/link/${"c".repeat(64)}/access`;
  assert.equal((await fetch(`${baseUrl}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download" }),
  })).status, 200);
  revoked = true;
  const beforeRevokedAttempt = auditEvents.length;
  assert.equal((await fetch(`${baseUrl}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download" }),
  })).status, 403);
  assert.equal(auditEvents.length, beforeRevokedAttempt);
  revoked = false;
  expired = true;
  assert.equal((await fetch(`${baseUrl}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download" }),
  })).status, 410);
  expired = false;

  revokeOnDecrypt = true;
  assert.equal((await fetch(`${baseUrl}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download" }),
  })).status, 403);
  revokeOnDecrypt = false;
  revoked = false;
});

test("revoked and expired public links cannot access preview pages", async () => {
  permission = "viewer";
  const url = `${baseUrl}/api/shares/link/${"b".repeat(64)}/access`;
  const postPreview = () => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "view", page: 1, sessionId: "123e4567-e89b-42d3-a456-426614174000" }),
  });

  revoked = true;
  assert.equal((await postPreview()).status, 403);
  revoked = false;
  expired = true;
  assert.equal((await postPreview()).status, 410);
  expired = false;
});

test("conditional headers cannot turn a denied download into a cached response", async () => {
  permission = "viewer";
  const response = await request(viewerId, `/api/documents/${documentId}/download`, {
    "If-None-Match": '"previously-authorized-content"',
    "If-Modified-Since": new Date().toUTCString(),
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("etag"), null);
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("logout revocation rejects the same JWT on a later request", async () => {
  currentUserId = viewerId;
  const token = tokenFor(viewerId);
  const headers = { Authorization: `Bearer ${token}` };
  const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers,
  });
  assert.equal(logoutResponse.status, 200);
  assert.match(logoutResponse.headers.get("cache-control"), /no-store/);

  const followupResponse = await fetch(`${baseUrl}/api/auth/me`, { headers });
  assert.equal(followupResponse.status, 401);
});

test("protected routes reject missing and malformed tokens", async () => {
  const expiredToken = jwt.sign({ id: viewerId }, process.env.JWT_SECRET, {
    expiresIn: -1,
  });
  const wrongAlgorithmToken = jwt.sign(
    { id: viewerId },
    process.env.JWT_SECRET,
    { algorithm: "HS384", expiresIn: "5m" }
  );
  const missingToken = await fetch(`${baseUrl}/api/auth/me`);
  const malformedToken = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Bearer not-a-jwt" },
  });
  const expiredResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  const wrongAlgorithmResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${wrongAlgorithmToken}` },
  });
  assert.equal(missingToken.status, 401);
  assert.equal(malformedToken.status, 401);
  assert.equal(expiredResponse.status, 401);
  assert.equal(wrongAlgorithmResponse.status, 401);
});
