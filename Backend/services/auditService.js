const crypto = require("crypto");
const mongoose = require("mongoose");
const AuditEvent = require("../models/AuditEvent");
const AuditChainState = require("../models/AuditChainState");

const GENESIS_HASH = "0".repeat(64);
const ACTIONS = new Set(["LOGIN", "UPLOAD", "SHARE", "REVOKE", "VIEW", "DOWNLOAD"]);

function canonicalEvent(event) {
  return JSON.stringify({
    sequence: event.sequence,
    actorId: String(event.actorId),
    actorType: event.actorType,
    action: event.action,
    documentId: event.documentId ? String(event.documentId) : null,
    documentOwnerId: event.documentOwnerId ? String(event.documentOwnerId) : null,
    timestamp: new Date(event.timestamp).toISOString(),
    previousHash: event.previousHash,
    details: event.details ?? null,
  });
}

function hashEvent(event) {
  return crypto.createHash("sha256").update(canonicalEvent(event)).digest("hex");
}

/**
 * Appends one event and advances the global chain head in the same MongoDB
 * transaction. The singleton state document serializes concurrent writers;
 * MongoDB retries transient write conflicts through withTransaction().
 */
async function recordAuditEvent({ actorId, actorType = "user", action, documentId = null, documentOwnerId = null, details = null }) {
  if (!actorId || !ACTIONS.has(action) || !["user", "public_link"].includes(actorType)) {
    throw new Error("Invalid audit event fields.");
  }

  // Initialize before opening concurrent transactions so first-writer upserts do
  // not race on the singleton document's unique _id.
  await AuditChainState.updateOne(
    { _id: "global" },
    { $setOnInsert: { sequence: 0, lastHash: GENESIS_HASH } },
    { upsert: true }
  );
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      await AuditChainState.updateOne(
        { _id: "global" },
        { $setOnInsert: { sequence: 0, lastHash: GENESIS_HASH } },
        { upsert: true, session }
      );
      const state = await AuditChainState.findById("global").session(session);
      const event = {
        actorId: String(actorId),
        actorType,
        action,
        documentId,
        documentOwnerId,
        timestamp: new Date(),
        sequence: state.sequence + 1,
        previousHash: state.lastHash,
        details,
      };
      event.eventHash = hashEvent(event);
      const [created] = await AuditEvent.create([event], { session });
      const update = await AuditChainState.updateOne(
        { _id: "global", sequence: state.sequence, lastHash: state.lastHash },
        { $set: { sequence: event.sequence, lastHash: event.eventHash } },
        { session }
      );
      if (update.modifiedCount !== 1) {
        const error = new Error("Audit chain head changed concurrently; retry the operation.");
        error.errorLabels = ["TransientTransactionError"];
        throw error;
      }
      result = created;
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function verifyAuditChain() {
  const events = await AuditEvent.find({}).sort({ sequence: 1 }).lean();
  let expectedSequence = 1;
  let previousHash = GENESIS_HASH;
  const issues = [];

  for (const event of events) {
    if (event.sequence !== expectedSequence) {
      issues.push({ sequence: event.sequence, reason: "sequence_gap_or_reordering", expectedSequence });
    }
    if (event.previousHash !== previousHash) {
      issues.push({ sequence: event.sequence, reason: "previous_hash_mismatch" });
    }
    const calculatedHash = hashEvent(event);
    if (event.eventHash !== calculatedHash) {
      issues.push({ sequence: event.sequence, reason: "event_hash_mismatch" });
    }
    previousHash = event.eventHash;
    expectedSequence += 1;
  }

  const state = await AuditChainState.findById("global").lean();
  const sequence = expectedSequence - 1;
  if ((state?.sequence || 0) !== sequence || (state?.lastHash || GENESIS_HASH) !== previousHash) {
    issues.push({ reason: "chain_head_mismatch" });
  }

  return { valid: issues.length === 0, eventCount: events.length, issues };
}

async function getDocumentAuditEvents(documentId) {
  return AuditEvent.find({ documentId }).sort({ sequence: 1 }).lean();
}

async function getActorAuditEvents(actorId) {
  return AuditEvent.find({ actorId: String(actorId) }).sort({ sequence: 1 }).lean();
}

module.exports = {
  ACTIONS,
  GENESIS_HASH,
  canonicalEvent,
  hashEvent,
  recordAuditEvent,
  verifyAuditChain,
  getDocumentAuditEvents,
  getActorAuditEvents,
};
