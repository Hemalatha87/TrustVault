const mongoose = require("mongoose");

const documentSchema = new mongoose.Schema(
  {
    originalName: {
      type: String,
      required: [true, "Original file name is required."],
      trim: true,
      maxlength: [255, "File name cannot exceed 255 characters."],
    },
    storedName: {
      type: String,
      required: [true, "Stored file name is required."],
      unique: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: [true, "MIME type is required."],
      trim: true,
    },
    fileSize: {
      type: Number,
      required: [true, "File size is required."],
      min: [1, "File cannot be empty."],
      max: [10 * 1024 * 1024, "File size cannot exceed 10 MB."],
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Document owner is required."],
      index: true,
    },
    encryptionAlgorithm: {
      type: String,
      required: true,
      default: "aes-256-gcm",
    },
    iv: {
      type: String,
      required: true,
    },
    salt: {
      type: String,
      required: true,
    },
    authenticationTag: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        delete ret.storedName;
        delete ret.encryptionAlgorithm;
        delete ret.iv;
        delete ret.salt;
        delete ret.authenticationTag;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model("Document", documentSchema);
