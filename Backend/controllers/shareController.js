const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const Document = require("../models/Document");
const User = require("../models/User");
const Share = require("../models/Share");
const AccessHistory = require("../models/AccessHistory");
const { recordAuditEvent } = require("../services/auditService");
const { readAndDecryptFile } = require("../services/encryptionService");
const { getDocumentPreviewPage, applyDynamicWatermark } = require("../services/previewService");
const { buildContentDisposition } = require("./documentController");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_PERMISSIONS = ["viewer", "downloader"];

function hashShareToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function parseExpiration({ expiresAt, expiresInHours }, defaultHours = null) {
  if (expiresAt !== undefined && expiresAt !== null && expiresAt !== "") {
    const parsed = new Date(expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      return { error: "Invalid expiration date." };
    }
    if (parsed.getTime() <= Date.now()) {
      return { error: "Expiration date must be in the future." };
    }
    return { date: parsed };
  }

  if (expiresInHours !== undefined && expiresInHours !== null && expiresInHours !== "") {
    const hours = Number(expiresInHours);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 8760) {
      return { error: "expiresInHours must be a number between 0 and 8760." };
    }
    return { date: new Date(Date.now() + hours * 60 * 60 * 1000) };
  }

  if (defaultHours !== null) {
    return { date: new Date(Date.now() + defaultHours * 60 * 60 * 1000) };
  }

  return { date: null };
}

async function findValidShareByToken(rawToken, { includePasswordHash = false } = {}) {
  if (!rawToken || typeof rawToken !== "string" || !/^[0-9a-fA-F]{64}$/.test(rawToken)) {
    return { errorStatus: 404, errorMessage: "Sharing link not found." };
  }

  const tokenHash = hashShareToken(rawToken);
  let query = Share.findOne({ shareTokenHash: tokenHash }).populate("document");
  if (includePasswordHash) {
    query = query.select("+passwordHash");
  }

  const share = await query;
  if (!share) {
    return { errorStatus: 404, errorMessage: "Sharing link not found." };
  }

  if (share.isRevoked) {
    return { errorStatus: 403, errorMessage: "This sharing link has been revoked." };
  }

  if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) {
    return { errorStatus: 410, errorMessage: "This sharing link has expired." };
  }

  if (!share.document) {
    return { errorStatus: 404, errorMessage: "Shared document no longer exists." };
  }

  return { share };
}

/**
 * POST /api/shares
 * Shares a document owned by the authenticated user with another registered user by email.
 */
async function shareWithUser(req, res, next) {
  try {
    const body = req.body || {};
    const { documentId, permission = "viewer" } = body;
    const rawEmail = body.recipientEmail ?? body.email ?? "";
    const recipientEmail =
      typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res.status(400).json({
        success: false,
        message: "Valid documentId is required.",
      });
    }

    if (!VALID_PERMISSIONS.includes(permission)) {
      return res.status(400).json({
        success: false,
        message: "Permission must be either 'viewer' or 'downloader'.",
      });
    }

    if (!recipientEmail || !EMAIL_REGEX.test(recipientEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid recipient email address.",
      });
    }

    const expResult = parseExpiration(body, null);
    if (expResult.error) {
      return res.status(400).json({
        success: false,
        message: expResult.error,
      });
    }

    const document = await Document.findById(documentId);
    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found.",
      });
    }

    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only the document owner can share it.",
      });
    }

    const recipient = await User.findOne({ email: recipientEmail });
    if (!recipient) {
      return res.status(404).json({
        success: false,
        message: "Recipient user not found.",
      });
    }

    if (recipient._id.toString() === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: "You cannot share a document with yourself.",
      });
    }

    const existing = await Share.findOne({
      document: document._id,
      recipient: recipient._id,
      isRevoked: false,
    });

    if (existing) {
      if (!existing.expiresAt || existing.expiresAt.getTime() > Date.now()) {
        return res.status(409).json({
          success: false,
          message: "Document is already actively shared with this user.",
        });
      }
      // Retire expired share so a new active share can be created cleanly
      existing.isRevoked = true;
      await existing.save();
    }

    const share = await Share.create({
      document: document._id,
      owner: req.user._id,
      recipient: recipient._id,
      permission,
      expiresAt: expResult.date,
    });

    await recordAuditEvent({
      actorId: req.user._id,
      action: "SHARE",
      documentId: document._id,
      documentOwnerId: document.owner,
      details: { shareId: share._id, permission, recipientId: recipient._id },
    }).catch(async (error) => {
      await Share.deleteOne({ _id: share._id });
      throw error;
    });

    await share.populate([
      { path: "document", select: "originalName mimeType fileSize createdAt" },
      { path: "recipient", select: "fullName email role" },
    ]);

    return res.status(201).json({
      success: true,
      message: "Document shared successfully.",
      share,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Document is already actively shared with this user.",
      });
    }
    next(error);
  }
}

/**
 * POST /api/shares/link
 * Creates a cryptographically random sharing link (stored as SHA-256 hash).
 */
async function createShareLink(req, res, next) {
  try {
    const body = req.body || {};
    const { documentId, permission = "viewer", password } = body;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res.status(400).json({
        success: false,
        message: "Valid documentId is required.",
      });
    }

    if (!VALID_PERMISSIONS.includes(permission)) {
      return res.status(400).json({
        success: false,
        message: "Permission must be either 'viewer' or 'downloader'.",
      });
    }

    const expResult = parseExpiration(body, 24);
    if (expResult.error) {
      return res.status(400).json({
        success: false,
        message: expResult.error,
      });
    }

    const document = await Document.findById(documentId);
    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found.",
      });
    }

    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only the document owner can create sharing links.",
      });
    }

    let passwordHash = null;
    let hasPassword = false;
    if (password !== undefined && password !== null && password !== "") {
      if (typeof password !== "string" || password.length < 4 || password.length > 128) {
        return res.status(400).json({
          success: false,
          message: "Link password must be between 4 and 128 characters.",
        });
      }
      passwordHash = await bcrypt.hash(password, 10);
      hasPassword = true;
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const shareTokenHash = hashShareToken(rawToken);

    const share = await Share.create({
      document: document._id,
      owner: req.user._id,
      recipient: null,
      permission,
      shareTokenHash,
      expiresAt: expResult.date,
      passwordHash,
      hasPassword,
    });

    await recordAuditEvent({
      actorId: req.user._id,
      action: "SHARE",
      documentId: document._id,
      documentOwnerId: document.owner,
      details: { shareId: share._id, permission, publicLink: true },
    }).catch(async (error) => {
      await Share.deleteOne({ _id: share._id });
      throw error;
    });

    await share.populate("document", "originalName mimeType fileSize createdAt");

    return res.status(201).json({
      success: true,
      message: "Secure sharing link created successfully.",
      token: rawToken,
      shareUrl: `/api/shares/link/${rawToken}`,
      share,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/shares/sent
 * Lists all shares created by the authenticated user.
 */
async function getSentShares(req, res, next) {
  try {
    const shares = await Share.find({ owner: req.user._id })
      .sort({ createdAt: -1 })
      .populate("document", "originalName mimeType fileSize createdAt")
      .populate("recipient", "fullName email role");

    return res.status(200).json({
      success: true,
      count: shares.length,
      shares,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/shares/received
 * Lists all active shares where the authenticated user is the recipient.
 */
async function getReceivedShares(req, res, next) {
  try {
    const now = new Date();
    const shares = await Share.find({
      recipient: req.user._id,
      isRevoked: false,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    })
      .sort({ createdAt: -1 })
      .populate("document", "originalName mimeType fileSize createdAt")
      .populate("owner", "fullName email");

    return res.status(200).json({
      success: true,
      count: shares.length,
      shares,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/shares/:id/permission
 * Updates permission ("viewer" or "downloader") on an active share owned by the caller.
 */
async function updateSharePermission(req, res, next) {
  try {
    const { id } = req.params;
    const { permission } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid share identifier.",
      });
    }

    if (!VALID_PERMISSIONS.includes(permission)) {
      return res.status(400).json({
        success: false,
        message: "Permission must be either 'viewer' or 'downloader'.",
      });
    }

    const share = await Share.findById(id);
    if (!share) {
      return res.status(404).json({
        success: false,
        message: "Share not found.",
      });
    }

    if (share.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only the document owner can update share permissions.",
      });
    }

    if (share.isRevoked) {
      return res.status(400).json({
        success: false,
        message: "Cannot update permission on a revoked share.",
      });
    }

    share.permission = permission;
    await share.save();

    await share.populate([
      { path: "document", select: "originalName mimeType fileSize createdAt" },
      { path: "recipient", select: "fullName email role" },
    ]);

    return res.status(200).json({
      success: true,
      message: "Share permission updated successfully.",
      share,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/shares/:id
 * Revokes a user share or sharing link owned by the authenticated user.
 */
async function revokeShare(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid share identifier.",
      });
    }

    const share = await Share.findById(id);
    if (!share) {
      return res.status(404).json({
        success: false,
        message: "Share not found.",
      });
    }

    if (share.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only the document owner can revoke access.",
      });
    }

    share.isRevoked = true;
    await share.save();

    try {
      await recordAuditEvent({
        actorId: req.user._id,
        action: "REVOKE",
        documentId: share.document,
        documentOwnerId: share.owner,
        details: { shareId: share._id },
      });
    } catch (error) {
      share.isRevoked = false;
      await share.save().catch(() => {});
      throw error;
    }

    return res.status(200).json({
      success: true,
      message: "Share access revoked successfully.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/shares/link/:token
 * Public endpoint returning safe metadata for a valid sharing link.
 */
async function getShareLinkInfo(req, res, next) {
  try {
    const result = await findValidShareByToken(req.params.token);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const { share } = result;
    return res.status(200).json({
      success: true,
      share: {
        id: share._id,
        permission: share.permission,
        expiresAt: share.expiresAt,
        passwordProtected: share.hasPassword,
        document: {
          id: share.document._id,
          originalName: share.document.originalName,
          mimeType: share.document.mimeType,
          fileSize: share.document.fileSize,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/shares/link/:token/access
 * Public endpoint that validates token, expiration, revocation, optional password,
 * and permissions before decrypting and serving the document via AES-256-GCM.
 */
async function accessShareLink(req, res, next) {
  try {
    const result = await findValidShareByToken(req.params.token, {
      includePasswordHash: true,
    });
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const { share } = result;
    const body = req.body || {};

    if (share.hasPassword || share.passwordHash) {
      const candidatePassword =
        typeof body.password === "string" ? body.password : "";
      if (!candidatePassword) {
        return res.status(401).json({
          success: false,
          message: "Password is required to access this link.",
        });
      }

      const passwordMatches = await bcrypt.compare(
        candidatePassword,
        share.passwordHash
      );
      if (!passwordMatches) {
        return res.status(401).json({
          success: false,
          message: "Incorrect link password.",
        });
      }
    }

    const action = body.action || "view";
    if (!["view", "download"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "Action must be either 'view' or 'download'.",
      });
    }

    if (action === "download" && share.permission !== "downloader") {
      return res.status(403).json({
        success: false,
        message: "Download not permitted. This sharing link grants viewer-only access.",
      });
    }

    const doc = share.document;
    const rawSessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    const sessionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawSessionId)
      ? rawSessionId
      : crypto.randomUUID();
    if (action === "view") {
      const rawPage = body.page;
      if (rawPage !== undefined && (!Number.isInteger(rawPage) || rawPage < 1)) {
        return res.status(400).json({ success: false, message: "Invalid preview page number." });
      }
      const identity = `Public session ${sessionId}`;
      const preview = await getDocumentPreviewPage({
        document: doc,
        viewerKey: `public-share:${share._id}`,
        identity,
        pageNumber: rawPage || 1,
        loadBuffer: () => readAndDecryptFile({
          storedName: doc.storedName,
          encryptionAlgorithm: doc.encryptionAlgorithm,
          iv: doc.iv,
          salt: doc.salt,
          authenticationTag: doc.authenticationTag,
        }),
      });
      const finalResult = await findValidShareByToken(req.params.token, {
        includePasswordHash: true,
      });
      if (finalResult.errorStatus) {
        return res.status(finalResult.errorStatus).json({
          success: false,
          message: finalResult.errorMessage,
        });
      }
      const finalShare = finalResult.share;
      if (finalShare.hasPassword || finalShare.passwordHash) {
        const candidatePassword = typeof body.password === "string" ? body.password : "";
        if (!candidatePassword || !(await bcrypt.compare(candidatePassword, finalShare.passwordHash))) {
          return res.status(401).json({ success: false, message: "Unable to validate link access." });
        }
      }
      const watermarkedBuffer = await applyDynamicWatermark(
        preview.buffer,
        identity,
        new Date().toISOString()
      );

      const sendResult = await findValidShareByToken(req.params.token);
      if (sendResult.errorStatus) {
        return res.status(sendResult.errorStatus).json({
          success: false,
          message: sendResult.errorMessage,
        });
      }
      const accessRecord = await AccessHistory.create({
        document: doc._id,
        user: null,
        visitorType: "link_visitor",
        action,
        share: sendResult.share._id,
      });
      try {
        await recordAuditEvent({
          actorId: sessionId,
          actorType: "public_link",
          action: "VIEW",
          documentId: doc._id,
          documentOwnerId: sendResult.share.owner,
          details: { shareId: sendResult.share._id, page: preview.pageNumber },
        });
      } catch (error) {
        if (accessRecord?._id) await AccessHistory.deleteOne({ _id: accessRecord._id }).catch(() => {});
        throw error;
      }

      res.set({
        "Content-Type": "image/png",
        "Content-Length": watermarkedBuffer.length,
        "X-Preview-Page": String(preview.pageNumber),
        "X-Preview-Page-Count": String(preview.pageCount),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        Pragma: "no-cache",
        Expires: "0",
      });
      return res.status(200).send(watermarkedBuffer);
    }

    const decryptedBuffer = await readAndDecryptFile({
      storedName: doc.storedName,
      encryptionAlgorithm: doc.encryptionAlgorithm,
      iv: doc.iv,
      salt: doc.salt,
      authenticationTag: doc.authenticationTag,
    });

    const sendResult = await findValidShareByToken(req.params.token);
    if (sendResult.errorStatus) {
      return res.status(sendResult.errorStatus).json({
        success: false,
        message: sendResult.errorMessage,
      });
    }
    if (action === "download" && sendResult.share.permission !== "downloader") {
      return res.status(403).json({ success: false, message: "Download permission was revoked." });
    }

    const accessRecord = await AccessHistory.create({
      document: doc._id,
      user: null,
      visitorType: "link_visitor",
      action,
      share: sendResult.share._id,
    });
    try {
      await recordAuditEvent({
        actorId: sessionId,
        actorType: "public_link",
        action: action.toUpperCase(),
        documentId: doc._id,
        documentOwnerId: sendResult.share.owner,
        details: { shareId: sendResult.share._id },
      });
    } catch (error) {
      if (accessRecord?._id) await AccessHistory.deleteOne({ _id: accessRecord._id }).catch(() => {});
      throw error;
    }

    const disposition = action === "download" ? "attachment" : "inline";

    res.set({
      "Content-Type": doc.mimeType,
      "Content-Length": decryptedBuffer.length,
      "Content-Disposition": buildContentDisposition(doc.originalName, disposition),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
      Expires: "0",
    });

    return res.status(200).send(decryptedBuffer);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  shareWithUser,
  createShareLink,
  getSentShares,
  getReceivedShares,
  updateSharePermission,
  revokeShare,
  getShareLinkInfo,
  accessShareLink,
};
