const mongoose = require("mongoose");

/**
 * Resolves the MongoDB connection URI from environment variables.
 * Supports direct MONGO_URI values as well as ${MONGODB_USERNAME} /
 * ${MONGODB_PASSWORD} placeholders so credentials stay in env vars.
 */
function resolveMongoUri() {
  let uri = process.env.MONGO_URI;

  if (!uri) {
    throw new Error("MONGO_URI is not defined in environment variables.");
  }

  if (process.env.MONGODB_USERNAME) {
    uri = uri.replace(
      "${MONGODB_USERNAME}",
      encodeURIComponent(process.env.MONGODB_USERNAME)
    );
  }

  if (process.env.MONGODB_PASSWORD) {
    const encodedPassword = encodeURIComponent(process.env.MONGODB_PASSWORD);
    uri = uri
      .replace("${MONGODB_PASSWORD}", encodedPassword)
      .replace("YOUR_NEW_PASSWORD", encodedPassword);
  }

  if (uri.includes("YOUR_NEW_PASSWORD") || /\$\{[^}]+\}/.test(uri)) {
    throw new Error(
      "MONGO_URI contains unresolved credential placeholders. Update .env with valid credentials."
    );
  }

  return uri;
}

/**
 * Connects to MongoDB Atlas using Mongoose.
 */
async function connectDB() {
  const mongoUri = resolveMongoUri();

  mongoose.connection.on("error", (err) => {
    console.error("MongoDB runtime error:", err.message);
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected.");
  });

  const conn = await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`MongoDB connected: ${conn.connection.host}`);
  return conn;
}

/**
 * Returns the current Mongoose connection state as a human-readable string.
 */
function getDbStatus() {
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  return states[mongoose.connection.readyState] || "unknown";
}

module.exports = { connectDB, getDbStatus };
