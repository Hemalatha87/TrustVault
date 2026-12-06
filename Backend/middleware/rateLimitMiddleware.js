/**
 * Lightweight sliding-window rate limiter middleware for public endpoints.
 */
function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxRequests = 60,
  message = "Too many requests. Please try again later.",
} = {}) {
  const hits = new Map();

  function pruneStaleEntries(now) {
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 1000) {
      pruneStaleEntries(now);
    }

    const clientKey = req.ip || req.socket?.remoteAddress || "unknown";
    let entry = hits.get(clientKey);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(clientKey, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, maxRequests - entry.count);
    res.set({
      "X-RateLimit-Limit": String(maxRequests),
      "X-RateLimit-Remaining": String(remaining),
    });

    if (entry.count > maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );
      res.set("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message,
      });
    }

    next();
  };
}

const publicShareLinkLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: Number(process.env.PUBLIC_LINK_RATE_LIMIT_MAX) || 60,
  message: "Too many link access requests. Please try again later.",
});

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
  message: "Too many authentication attempts. Please try again later.",
});

const previewRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: Number(process.env.PREVIEW_RATE_LIMIT_MAX) || 60,
  message: "Too many preview requests. Please try again later.",
});

module.exports = {
  createRateLimiter,
  publicShareLinkLimiter,
  authRateLimiter,
  previewRateLimiter,
};
