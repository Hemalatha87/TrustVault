const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { publicShareLinkLimiter } = require("../middleware/rateLimitMiddleware");
const { noStore } = require("../middleware/noStoreMiddleware");
const { getDocumentAccessHistory } = require("../controllers/documentController");
const {
  shareWithUser,
  createShareLink,
  getSentShares,
  getReceivedShares,
  updateSharePermission,
  revokeShare,
  getShareLinkInfo,
  accessShareLink,
} = require("../controllers/shareController");

const router = express.Router();

// Public rate-limited sharing link endpoints
router.get("/link/:token", noStore, publicShareLinkLimiter, getShareLinkInfo);
router.post("/link/:token/access", noStore, publicShareLinkLimiter, accessShareLink);

// Protected authenticated sharing management endpoints
router.use(noStore, protect);

router.post("/", shareWithUser);
router.post("/link", createShareLink);
router.get("/sent", getSentShares);
router.get("/received", getReceivedShares);
router.get("/document/:id/history", getDocumentAccessHistory);
router.patch("/:id/permission", updateSharePermission);
router.delete("/:id", revokeShare);

module.exports = router;
