const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { uploadAndValidateDocument } = require("../middleware/uploadMiddleware");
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

router.use(protect);

router.post("/upload", uploadAndValidateDocument, uploadDocument);
router.get("/", listDocuments);
router.get("/:id/preview", previewDocument);
router.get("/:id/download", downloadDocument);
router.get("/:id/history", getDocumentAccessHistory);
router.get("/:id", getDocumentById);
router.delete("/:id", deleteDocument);

module.exports = router;
