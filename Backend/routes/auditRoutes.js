const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { noStore } = require("../middleware/noStoreMiddleware");
const {
  getMyAuditEvents,
  getDocumentAuditHistory,
  verifyDocumentAuditHistory,
} = require("../controllers/auditController");

const router = express.Router();
router.use(noStore, protect);
router.get("/me", getMyAuditEvents);
router.get("/documents/:id", getDocumentAuditHistory);
router.get("/documents/:id/verify", verifyDocumentAuditHistory);

module.exports = router;
