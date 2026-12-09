const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "audit-authorization-test-secret";
const ownerId = new mongoose.Types.ObjectId();
const outsiderId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();
const documentId = new mongoose.Types.ObjectId();
let deleted = false;
const retainedEvents = [{ _id: new mongoose.Types.ObjectId(), documentId, documentOwnerId: ownerId, action: "UPLOAD", sequence: 1 }];

const User = require("../models/User");
const Document = require("../models/Document");
const AuditEvent = require("../models/AuditEvent");
const AuditChainState = require("../models/AuditChainState");
const RevokedToken = require("../models/RevokedToken");
const saved = {
  userFind: User.findById,
  documentFind: Document.findById,
  eventOne: AuditEvent.findOne,
  eventFind: AuditEvent.find,
  stateFind: AuditChainState.findById,
  revokedExists: RevokedToken.exists,
};
User.findById = (id) => ({ select: async () => ({ _id: id, role: String(id) === String(adminId) ? "admin" : "user" }) });
Document.findById = () => ({ select() { return this; }, lean: async () => deleted ? null : { owner: ownerId } });
AuditEvent.findOne = () => ({ select() { return this; }, lean: async () => retainedEvents[0] || null });
AuditEvent.find = (filter) => ({
  sort() { return this; },
  lean: async () => filter.documentId ? retainedEvents.filter((event) => String(event.documentId) === String(filter.documentId)) : [],
});
AuditChainState.findById = () => ({ lean: async () => null });
RevokedToken.exists = async () => null;

const { app } = require("../server");
let server;
let baseUrl;
function authHeader(userId) {
  const token = jwt.sign({ id: userId.toString() }, process.env.JWT_SECRET, { expiresIn: "5m" });
  return { Authorization: `Bearer ${token}` };
}
async function getAudit(userId) {
  return fetch(`${baseUrl}/api/audit/documents/${documentId}`, { headers: authHeader(userId) });
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  User.findById = saved.userFind;
  Document.findById = saved.documentFind;
  AuditEvent.findOne = saved.eventOne;
  AuditEvent.find = saved.eventFind;
  AuditChainState.findById = saved.stateFind;
  RevokedToken.exists = saved.revokedExists;
});

test("audit history is hidden from outsiders and readable by owner/admin", async () => {
  assert.equal((await getAudit(outsiderId)).status, 403);
  const ownerResponse = await getAudit(ownerId);
  assert.equal(ownerResponse.status, 200, await ownerResponse.text());
  assert.equal((await getAudit(adminId)).status, 200);
});

test("document audit history remains readable after document deletion", async () => {
  deleted = true;
  const response = await getAudit(ownerId);
  const responseText = await response.text();
  assert.equal(response.status, 200, responseText);
  const body = JSON.parse(responseText);
  assert.equal(body.count, retainedEvents.length);
  assert.equal(String(body.events[0].documentId), String(documentId));
});
