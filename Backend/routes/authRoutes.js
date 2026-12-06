const express = require("express");
const {
  register,
  login,
  getMe,
  logout,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { authRateLimiter } = require("../middleware/rateLimitMiddleware");
const { noStore } = require("../middleware/noStoreMiddleware");

const router = express.Router();

router.post("/register", noStore, authRateLimiter, register);
router.post("/login", noStore, authRateLimiter, login);
router.get("/me", noStore, protect, getMe);
router.post("/logout", noStore, protect, logout);

module.exports = router;
