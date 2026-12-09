const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const AuditEvent = require("../models/AuditEvent");
const AuditChainState = require("../models/AuditChainState");
const { recordAuditEvent, verifyAuditChain, hashEvent, GENESIS_HASH } = require("../services/auditService");

let events = [];
let state = { _id: "global", sequence: 0, lastHash: GENESIS_HASH };
let transactionQueue = Promise.resolve();
function query(value) {
  return { session() { return this; }, sort() { return this; }, lean() { return Promise.resolve(value); }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } };
}
const original = {
  startSession: mongoose.startSession,
  stateUpdate: AuditChainState.updateOne,
  stateFind: AuditChainState.findById,
  eventCreate: AuditEvent.create,
  eventFind: AuditEvent.find,
  eventOne: AuditEvent.findOne,
};
mongoose.startSession = async () => ({
  async withTransaction(callback) {
    let release;
    const prior = transactionQueue;
    transactionQueue = new Promise((resolve) => { release = resolve; });
    await prior;
    try { await callback(); } finally { release(); }
  },
  async endSession() {},
});
AuditChainState.updateOne = async (filter, update) => {
  if (update.$set) {
    if (filter.sequence !== state.sequence || filter.lastHash !== state.lastHash) return { modifiedCount: 0 };
    state = { ...state, ...update.$set };
    return { modifiedCount: 1 };
  }
  return { modifiedCount: 0 };
};
AuditChainState.findById = () => query({ ...state });
AuditEvent.create = async ([event]) => {
  const saved = { ...event, _id: new mongoose.Types.ObjectId() };
  events.push(saved);
  return [saved];
};
AuditEvent.find = () => query([...events].sort((a, b) => a.sequence - b.sequence));
AuditEvent.findOne = () => ({ select() { return this; }, lean: async () => null });

test("records all six required action types", async () => {
  events = [];
  state = { _id: "global", sequence: 0, lastHash: GENESIS_HASH };
  for (const action of ["LOGIN", "UPLOAD", "SHARE", "REVOKE", "VIEW", "DOWNLOAD"]) await recordAuditEvent({ actorId: "actor-1", action });
  assert.deepEqual(events.map((event) => event.action), ["LOGIN", "UPLOAD", "SHARE", "REVOKE", "VIEW", "DOWNLOAD"]);
  assert.deepEqual(events.map((event) => event.sequence), [1, 2, 3, 4, 5, 6]);
  assert.equal((await verifyAuditChain()).valid, true);
});

test("detects modified, deleted, and reordered events", async () => {
  events = [];
  state = { _id: "global", sequence: 0, lastHash: GENESIS_HASH };
  await recordAuditEvent({ actorId: "a", action: "LOGIN" });
  await recordAuditEvent({ actorId: "a", action: "UPLOAD" });
  const originalHash = events[0].eventHash;
  events[0].action = "DOWNLOAD";
  assert.equal((await verifyAuditChain()).valid, false);
  events[0].action = "LOGIN";
  assert.equal((await verifyAuditChain()).valid, true);
  events.splice(0, 1);
  assert.equal((await verifyAuditChain()).valid, false);
  events.unshift({ ...events[0], sequence: 1, eventHash: originalHash });
  [events[0].sequence, events[1].sequence] = [events[1].sequence, events[0].sequence];
  assert.equal((await verifyAuditChain()).valid, false);
});

test("serializes concurrent writers into one verifiable chain", async () => {
  events = [];
  state = { _id: "global", sequence: 0, lastHash: GENESIS_HASH };
  await Promise.all(Array.from({ length: 40 }, (_, index) => recordAuditEvent({ actorId: `actor-${index}`, action: "VIEW" })));
  assert.equal(events.length, 40);
  assert.deepEqual(events.map((event) => event.sequence), Array.from({ length: 40 }, (_, i) => i + 1));
  assert.equal((await verifyAuditChain()).valid, true);
});

test("event hash changes when canonical fields change", () => {
  const event = { sequence: 1, actorId: "u1", actorType: "user", action: "LOGIN", timestamp: new Date(), previousHash: GENESIS_HASH };
  assert.notEqual(hashEvent({ ...event, action: "DOWNLOAD" }), hashEvent(event));
});

test.after(() => {
  mongoose.startSession = original.startSession;
  AuditChainState.updateOne = original.stateUpdate;
  AuditChainState.findById = original.stateFind;
  AuditEvent.create = original.eventCreate;
  AuditEvent.find = original.eventFind;
  AuditEvent.findOne = original.eventOne;
});
