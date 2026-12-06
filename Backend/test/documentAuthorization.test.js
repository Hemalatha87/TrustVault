const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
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

const documentId = new mongoose.Types.ObjectId().toString();
const ownerId = new mongoose.Types.ObjectId().toString();
const viewerId = new mongoose.Types.ObjectId().toString();
const downloaderId = new mongoose.Types.ObjectId().toString();
let permission = "viewer";
let revoked = false;
let expired = false;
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
    : !revoked && !expired && query.isRevoked === false
      ? { _id: new mongoose.Types.ObjectId(), permission }
      : null;

  return {
    populate() { return this; },
    select() { return this; },
    then(resolve, reject) { return Promise.resolve(share).then(resolve, reject); },
  };
};
User.findById = () => ({ select: async () => ({ _id: currentUserId }) });
let currentUserId;
AccessHistory.create = async () => ({});
RevokedToken.exists = async ({ tokenHash }) =>
  revokedTokenHashes.has(tokenHash) ? { tokenHash } : null;
RevokedToken.updateOne = async ({ tokenHash }) => {
  revokedTokenHashes.add(tokenHash);
  return { acknowledged: true, upsertedCount: 1 };
};
encryptionService.readAndDecryptFile = async () => Buffer.from("fixture document bytes");
previewService.getDocumentPreviewPage = async ({ pageNumber = 1 }) => ({
  buffer: Buffer.from(`generated preview page ${pageNumber}`),
  pageCount: 3,
  pageNumber,
});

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
  assert.equal(await preview.text(), "generated preview page 1");
  assert.match(preview.headers.get("cache-control"), /no-store/);
  assert.equal((await request(viewerId, `/api/documents/${documentId}/download`)).status, 403);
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
    body: JSON.stringify({ action: "view", page: 1 }),
  });
  assert.equal(previewResponse.status, 200);
  assert.equal(previewResponse.headers.get("content-type"), "image/png");
  assert.equal(await previewResponse.text(), "generated preview page 1");
});

test("revoked and expired public links cannot access preview pages", async () => {
  permission = "viewer";
  const url = `${baseUrl}/api/shares/link/${"b".repeat(64)}/access`;
  const postPreview = () => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "view", page: 1 }),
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
