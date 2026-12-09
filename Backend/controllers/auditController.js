const mongoose = require("mongoose");
const Document = require("../models/Document");
const AuditEvent = require("../models/AuditEvent");
const {
  getDocumentAuditEvents,
  getActorAuditEvents,
  verifyAuditChain,
} = require("../services/auditService");

function isAdmin(req) {
  return req.user?.role === "admin";
}

async function authorizeDocumentAudit(req, res, documentId) {
  if (!mongoose.Types.ObjectId.isValid(documentId)) {
    res.status(400).json({ success: false, message: "Invalid document identifier." });
    return false;
  }

  // Preserve access to the audit trail after the document itself is deleted.
  const retainedEvent = await AuditEvent.findOne({ documentId }).select("documentOwnerId").lean();
  const document = await Document.findById(documentId).select("owner").lean();
  const ownerId = document?.owner || retainedEvent?.documentOwnerId;
  if (!ownerId) {
    res.status(404).json({ success: false, message: "Document audit history not found." });
    return false;
  }
  if (!isAdmin(req) && String(ownerId) !== String(req.user._id)) {
    res.status(403).json({ success: false, message: "Access denied to this audit history." });
    return false;
  }
  return true;
}

async function getMyAuditEvents(req, res, next) {
  try {
    const [events, verification] = await Promise.all([
      getActorAuditEvents(req.user._id),
      verifyAuditChain(),
    ]);
    res.status(200).json({ success: true, verification, events });
  } catch (error) {
    next(error);
  }
}

async function getDocumentAuditHistory(req, res, next) {
  try {
    if (!(await authorizeDocumentAudit(req, res, req.params.id))) return;
    const [events, verification] = await Promise.all([
      getDocumentAuditEvents(req.params.id),
      verifyAuditChain(),
    ]);
    res.status(200).json({ success: true, verification, count: events.length, events });
  } catch (error) {
    next(error);
  }
}

async function verifyDocumentAuditHistory(req, res, next) {
  try {
    if (!(await authorizeDocumentAudit(req, res, req.params.id))) return;
    const [events, verification] = await Promise.all([
      getDocumentAuditEvents(req.params.id),
      verifyAuditChain(),
    ]);
    res.status(200).json({ success: true, verification, count: events.length });
  } catch (error) {
    next(error);
  }
}

module.exports = { getMyAuditEvents, getDocumentAuditHistory, verifyDocumentAuditHistory };
