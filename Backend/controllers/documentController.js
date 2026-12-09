const mongoose = require("mongoose");
const Document = require("../models/Document");
const Share = require("../models/Share");
const AccessHistory = require("../models/AccessHistory");
const { recordAuditEvent } = require("../services/auditService");
const {
  encryptAndSaveFile,
  readAndDecryptFile,
  deleteStoredFile,
} = require("../services/encryptionService");
const {
  getDocumentPreviewPage,
  applyDynamicWatermark,
  deleteDocumentPreviews,
} = require("../services/previewService");

/**
 * Builds a safe Content-Disposition header value that avoids header injection.
 */
function buildContentDisposition(fileName, disposition = "attachment") {
  const asciiFallback = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * Verifies whether a user is authorized to view or download a document
 * as its owner or via an active, non-revoked, non-expired recipient share.
 */
async function resolveAuthorizedDocument(documentId, userId, action) {
  if (!mongoose.Types.ObjectId.isValid(documentId)) {
    return { errorStatus: 400, errorMessage: "Invalid document identifier." };
  }

  const document = await Document.findById(documentId);
  if (!document) {
    return { errorStatus: 404, errorMessage: "Document not found." };
  }

  if (document.owner.toString() === userId.toString()) {
    return { document, visitorType: "owner", share: null };
  }

  const now = new Date();
  const share = await Share.findOne({
    document: document._id,
    recipient: userId,
    isRevoked: false,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  });

  if (!share) {
    return {
      errorStatus: 403,
      errorMessage: "Access denied. You do not have permission to access this document.",
    };
  }

  if (action === "download" && share.permission !== "downloader") {
    return {
      errorStatus: 403,
      errorMessage: "Download not permitted. Your access level is viewer only.",
    };
  }

  return { document, visitorType: "recipient", share };
}

/**
 * Decrypts and streams a document for either preview ("view") or download ("download"),
 * recording an AccessHistory entry.
 */
async function serveAuthorizedDocument(req, res, next, action) {
  try {
    const authResult = await resolveAuthorizedDocument(
      req.params.id,
      req.user._id,
      action
    );

    if (authResult.errorStatus) {
      return res.status(authResult.errorStatus).json({
        success: false,
        message: authResult.errorMessage,
      });
    }

    const { document, visitorType, share } = authResult;

    if (action === "view") {
      const rawPage = req.query.page;
      if (rawPage !== undefined && (typeof rawPage !== "string" || !/^[1-9]\d*$/.test(rawPage))) {
        return res.status(400).json({ success: false, message: "Invalid preview page number." });
      }
      const pageNumber = rawPage === undefined ? 1 : Number(rawPage);
      const preview = await getDocumentPreviewPage({
        document,
        viewerKey: `user:${req.user._id}`,
        identity: req.user.email || req.user.fullName || String(req.user._id),
        pageNumber,
        loadBuffer: () => readAndDecryptFile({
          storedName: document.storedName,
          encryptionAlgorithm: document.encryptionAlgorithm,
          iv: document.iv,
          salt: document.salt,
          authenticationTag: document.authenticationTag,
        }),
      });
      const finalAuthorization = await resolveAuthorizedDocument(
        req.params.id,
        req.user._id,
        action
      );
      if (finalAuthorization.errorStatus) {
        return res.status(finalAuthorization.errorStatus).json({
          success: false,
          message: finalAuthorization.errorMessage,
        });
      }
      const watermarkedBuffer = await applyDynamicWatermark(
        preview.buffer,
        req.user.email || req.user.fullName || String(req.user._id),
        new Date().toISOString()
      );

      const sendAuthorization = await resolveAuthorizedDocument(
        req.params.id,
        req.user._id,
        action
      );
      if (sendAuthorization.errorStatus) {
        return res.status(sendAuthorization.errorStatus).json({
          success: false,
          message: sendAuthorization.errorMessage,
        });
      }

      const accessRecord = await AccessHistory.create({
        document: document._id,
        user: req.user._id,
        visitorType,
        action,
        share: sendAuthorization.share ? sendAuthorization.share._id : null,
      });
      try {
        await recordAuditEvent({
          actorId: req.user._id,
          action: "VIEW",
          documentId: document._id,
          documentOwnerId: document.owner,
          details: { shareId: sendAuthorization.share?._id || null, page: preview.pageNumber },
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
      storedName: document.storedName,
      encryptionAlgorithm: document.encryptionAlgorithm,
      iv: document.iv,
      salt: document.salt,
      authenticationTag: document.authenticationTag,
    });

    const sendAuthorization = await resolveAuthorizedDocument(
      req.params.id,
      req.user._id,
      action
    );
    if (sendAuthorization.errorStatus) {
      return res.status(sendAuthorization.errorStatus).json({
        success: false,
        message: sendAuthorization.errorMessage,
      });
    }

    const accessRecord = await AccessHistory.create({
      document: document._id,
      user: req.user._id,
      visitorType,
      action,
      share: sendAuthorization.share ? sendAuthorization.share._id : null,
    });
    try {
      await recordAuditEvent({
        actorId: req.user._id,
        action: "DOWNLOAD",
        documentId: document._id,
        documentOwnerId: document.owner,
        details: { shareId: sendAuthorization.share?._id || null },
      });
    } catch (error) {
      if (accessRecord?._id) await AccessHistory.deleteOne({ _id: accessRecord._id }).catch(() => {});
      throw error;
    }

    const disposition = action === "download" ? "attachment" : "inline";

    res.set({
      "Content-Type": document.mimeType,
      "Content-Length": decryptedBuffer.length,
      "Content-Disposition": buildContentDisposition(
        document.originalName,
        disposition
      ),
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

/**
 * POST /api/documents/upload
 * Encrypts and stores an authenticated user's uploaded document.
 */
async function uploadDocument(req, res, next) {
  let encryptedMeta = null;

  try {
    encryptedMeta = await encryptAndSaveFile(req.file.buffer);

    const document = await Document.create({
      originalName: req.file.sanitizedName,
      storedName: encryptedMeta.storedName,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      owner: req.user._id,
      encryptionAlgorithm: encryptedMeta.encryptionAlgorithm,
      iv: encryptedMeta.iv,
      salt: encryptedMeta.salt,
      authenticationTag: encryptedMeta.authenticationTag,
    });

    try {
      await recordAuditEvent({
        actorId: req.user._id,
        action: "UPLOAD",
        documentId: document._id,
        documentOwnerId: document.owner,
        details: { originalName: document.originalName, fileSize: document.fileSize },
      });
    } catch (auditError) {
      await document.deleteOne().catch(() => {});
      throw auditError;
    }

    return res.status(201).json({
      success: true,
      message: "Document uploaded and encrypted successfully.",
      document,
    });
  } catch (error) {
    if (encryptedMeta && encryptedMeta.storedName) {
      await deleteStoredFile(encryptedMeta.storedName).catch(() => {});
    }
    next(error);
  }
}

/**
 * GET /api/documents
 * Lists all documents owned by the authenticated user.
 */
async function listDocuments(req, res, next) {
  try {
    const documents = await Document.find({ owner: req.user._id })
      .sort({ createdAt: -1 })
      .select("originalName mimeType fileSize owner createdAt updatedAt");

    return res.status(200).json({
      success: true,
      count: documents.length,
      documents,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/documents/:id
 * Returns safe document metadata for the owner or an authorized recipient.
 */
async function getDocumentById(req, res, next) {
  try {
    const authResult = await resolveAuthorizedDocument(
      req.params.id,
      req.user._id,
      "view"
    );

    if (authResult.errorStatus) {
      return res.status(authResult.errorStatus).json({
        success: false,
        message: authResult.errorMessage,
      });
    }

    const { document, share } = authResult;
    await document.populate("owner", "fullName email");

    return res.status(200).json({
      success: true,
      accessRole: share ? share.permission : "owner",
      expiresAt: share?.expiresAt || null,
      document,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/documents/:id/preview
 * Previews an owned or shared document inline without forcing download.
 */
function previewDocument(req, res, next) {
  return serveAuthorizedDocument(req, res, next, "view");
}

/**
 * GET /api/documents/:id/download
 * Downloads an owned or downloader-shared document as an attachment.
 */
function downloadDocument(req, res, next) {
  return serveAuthorizedDocument(req, res, next, "download");
}

/**
 * GET /api/documents/:id/history
 * Returns access history for a document owned by the authenticated user.
 */
async function getDocumentAccessHistory(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document identifier.",
      });
    }

    const document = await Document.findById(id);
    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found.",
      });
    }

    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only the document owner can view access history.",
      });
    }

    const history = await AccessHistory.find({ document: document._id })
      .sort({ timestamp: -1 })
      .populate("user", "fullName email")
      .populate("share", "permission recipient isRevoked expiresAt");

    return res.status(200).json({
      success: true,
      count: history.length,
      history,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/documents/:id
 * Verifies ownership and removes the encrypted file, shares, access history, and document metadata.
 */
async function deleteDocument(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document identifier.",
      });
    }

    const document = await Document.findById(id);
    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found.",
      });
    }

    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You do not own this document.",
      });
    }

    await deleteDocumentPreviews(document._id);
    await deleteStoredFile(document.storedName);
    await Share.deleteMany({ document: document._id });
    await AccessHistory.deleteMany({ document: document._id });
    await document.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Document deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  buildContentDisposition,
  uploadDocument,
  listDocuments,
  getDocumentById,
  previewDocument,
  downloadDocument,
  getDocumentAccessHistory,
  deleteDocument,
};
