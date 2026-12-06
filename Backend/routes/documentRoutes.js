const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { uploadAndValidateDocument } = require("../middleware/uploadMiddleware");
const { noStore } = require("../middleware/noStoreMiddleware");
const { previewRateLimiter } = require("../middleware/rateLimitMiddleware");
const {
  uploadDocument,
  listDocuments,
  getDocumentById,
  previewDocument,
  downloadDocument,
  getDocumentAccessHistory,
  deleteDocument,
} = require("../controllers/documentController");

const router = express.Router();

router.use(noStore, protect);

router.post("/upload", uploadAndValidateDocument, uploadDocument);
router.get("/", listDocuments);
router.get("/:id/preview", previewRateLimiter, previewDocument);
router.get("/:id/download", downloadDocument);
router.get("/:id/history", getDocumentAccessHistory);
router.get("/:id", getDocumentById);
router.delete("/:id", deleteDocument);

module.exports = router;
