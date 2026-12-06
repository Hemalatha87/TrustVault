const jwt = require("jsonwebtoken");
const User = require("../models/User");

// In-memory store for explicitly logged-out tokens until they expire.
// Maps token string -> expiration timestamp in ms.
const revokedTokens = new Map();

function pruneExpiredRevokedTokens() {
  const now = Date.now();
  for (const [token, expiresAt] of revokedTokens.entries()) {
    if (expiresAt <= now) {
      revokedTokens.delete(token);
    }
  }
}

/**
 * Marks a JWT as revoked until its natural expiration timestamp.
 */
function revokeToken(token) {
  pruneExpiredRevokedTokens();
  const decoded = jwt.decode(token);
  const expiresAt =
    decoded && typeof decoded.exp === "number"
      ? decoded.exp * 1000
      : Date.now() + 24 * 60 * 60 * 1000;
  revokedTokens.set(token, expiresAt);
}

/**
 * Extracts a Bearer token from the Authorization header.
 */
function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== "string") {
    return null;
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }

  return parts[1] || null;
}

/**
 * Middleware to protect private routes using JWT verification.
 */
async function protect(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please provide a Bearer token.",
      });
    }

    pruneExpiredRevokedTokens();
    if (revokedTokens.has(token)) {
      return res.status(401).json({
        success: false,
        message: "Token has been revoked. Please log in again.",
      });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user no longer exists.",
      });
    }

    req.user = user;
    req.token = token;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Token expired. Please log in again.",
      });
    }
    if (error.name === "JsonWebTokenError" || error.name === "NotBeforeError") {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }
    next(error);
  }
}

/**
 * Role-based access control middleware for protected routes.
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Insufficient permissions.",
      });
    }
    next();
  };
}

module.exports = { protect, authorizeRoles, revokeToken };
