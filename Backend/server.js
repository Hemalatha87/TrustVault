const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");
const { connectDB, getDbStatus } = require("./config/db");
const { getMasterKey } = require("./services/encryptionService");

const app = express();

// Do not generate ETags for authenticated resources. Conditional requests still
// run through authorization, but no document response should become a 304.
app.set("etag", false);

app.set("trust proxy", 1);

// Security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

// Middleware
const exposedHeaders = [
  "Content-Disposition",
  "X-RateLimit-Limit",
  "X-RateLimit-Remaining",
  "Retry-After",
  "X-Preview-Page",
  "X-Preview-Page-Count",
];

const corsOptions = process.env.CLIENT_ORIGIN
  ? {
      origin: process.env.CLIENT_ORIGIN.split(",").map((o) => o.trim()),
      credentials: true,
      exposedHeaders,
    }
  : {
      exposedHeaders,
    };

app.use(cors(corsOptions));
app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: true, limit: "64kb" }));

// Health check endpoint
app.get("/api/health", (req, res) => {
  const dbStatus = getDbStatus();
  const isHealthy = dbStatus === "connected";

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "ok" : "degraded",
    service: "TrustVault API",
    database: dbStatus,
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// API routes
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/documents", require("./routes/documentRoutes"));
app.use("/api/shares", require("./routes/shareRoutes"));
app.use("/api/audit", require("./routes/auditRoutes"));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Centralized error handler
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload.",
    });
  }

  if (err.name === "ValidationError") {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: messages[0] || "Validation failed.",
      errors: messages,
    });
  }

  if (err.name === "CastError") {
    return res.status(400).json({
      success: false,
      message: "Invalid resource identifier.",
    });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "Duplicate value violates unique constraint.",
    });
  }

  const statusCode = err.statusCode || 500;
  const message =
    statusCode >= 500 ? "Internal server error." : err.message || "Request failed.";

  res.status(statusCode).json({
    success: false,
    message,
  });
});

const PORT = Number(process.env.PORT) || 5000;
let server;

async function startServer() {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not defined in environment variables.");
    }
    getMasterKey();

    await connectDB();

    server = app.listen(PORT, () => {
      console.log(`TrustVault server listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start TrustVault server:", error.message);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
