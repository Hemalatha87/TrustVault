const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const AuditEvent = require("../models/AuditEvent");

test("audit model rejects supported Mongoose update and delete operations", async () => {
  const updateOperations = [
    ["updateOne", () => AuditEvent.updateOne({}, { $set: { action: "DOWNLOAD" } })],
    ["updateMany", () => AuditEvent.updateMany({}, { $set: { action: "DOWNLOAD" } })],
    ["findOneAndUpdate", () => AuditEvent.findOneAndUpdate({}, { $set: { action: "DOWNLOAD" } })],
    ["replaceOne", () => AuditEvent.replaceOne({}, { action: "DOWNLOAD" })],
    ["findOneAndReplace", () => AuditEvent.findOneAndReplace({}, { action: "DOWNLOAD" })],
    ["deleteOne", () => AuditEvent.deleteOne({})],
    ["deleteMany", () => AuditEvent.deleteMany({})],
    ["findOneAndDelete", () => AuditEvent.findOneAndDelete({})],
  ];

  for (const [name, operation] of updateOperations) {
    await assert.rejects(operation(), /Audit events are append-only/, name);
  }
});

test("audit model rejects saving an existing event", async () => {
  const event = AuditEvent.hydrate({
    _id: new mongoose.Types.ObjectId(),
    actorId: "actor-1",
    actorType: "user",
    action: "LOGIN",
    timestamp: new Date(),
    sequence: 1,
    previousHash: "0".repeat(64),
    eventHash: "1".repeat(64),
  });
  await assert.rejects(event.save(), /Audit events are append-only/);
});

test("audit model rejects changes to immutable event fields", async () => {
  const event = AuditEvent.hydrate({
    _id: new mongoose.Types.ObjectId(),
    actorId: "actor-1",
    actorType: "user",
    action: "LOGIN",
    timestamp: new Date(),
    sequence: 1,
    previousHash: "0".repeat(64),
    eventHash: "1".repeat(64),
  });
  event.action = "DOWNLOAD";
  await assert.rejects(event.save(), /immutable/);
});
