const mongoose = require("mongoose");

const shareSchema = new mongoose.Schema(
  {
    document: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      required: [true, "Document reference is required."],
      index: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Owner reference is required."],
      index: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    permission: {
      type: String,
      enum: {
        values: ["viewer", "downloader"],
        message: "Permission must be either 'viewer' or 'downloader'.",
      },
      required: [true, "Permission level is required."],
      default: "viewer",
    },
    shareTokenHash: {
      type: String,
      default: undefined,
      select: false,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    hasPassword: {
      type: Boolean,
      default: false,
    },
    isRevoked: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        delete ret.shareTokenHash;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

// Unique hash index for sharing links only (allows multiple user shares without tokens)
shareSchema.index(
  { shareTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { shareTokenHash: { $type: "string" } },
  }
);

// Prevent duplicate active user-to-user shares for the same document and recipient
shareSchema.index(
  { document: 1, recipient: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recipient: { $type: "objectId" },
      isRevoked: false,
    },
  }
);

module.exports = mongoose.model("Share", shareSchema);
