const path = require("path");
const multer = require("multer");

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const ALLOWED_TYPES = {
  ".pdf": {
    mimeTypes: ["application/pdf"],
    verifySignature: (buf) =>
      buf.length >= 5 && buf.subarray(0, 5).equals(Buffer.from("%PDF-")),
  },
  ".doc": {
    mimeTypes: ["application/msword"],
    verifySignature: (buf) =>
      buf.length >= 8 &&
      buf
        .subarray(0, 8)
        .equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])),
  },
  ".docx": {
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    verifySignature: (buf) =>
      buf.length >= 4 &&
      buf
        .subarray(0, 4)
        .equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) &&
      buf.includes(Buffer.from("word/")) &&
      buf.includes(Buffer.from("[Content_Types].xml")),
  },
  ".jpg": {
    mimeTypes: ["image/jpeg"],
    verifySignature: (buf) =>
      buf.length >= 3 &&
      buf[0] === 0xff &&
      buf[1] === 0xd8 &&
      buf[2] === 0xff,
  },
  ".jpeg": {
    mimeTypes: ["image/jpeg"],
    verifySignature: (buf) =>
      buf.length >= 3 &&
      buf[0] === 0xff &&
      buf[1] === 0xd8 &&
      buf[2] === 0xff,
  },
  ".png": {
    mimeTypes: ["image/png"],
    verifySignature: (buf) =>
      buf.length >= 8 &&
      buf
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
};

function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || "document"));
  const cleaned = base
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/[\/\\<>:"|?*]/g, "_")
    .trim();

  if (!cleaned) {
    return "document";
  }
  return cleaned.slice(0, 255);
}

class FileValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "FileValidationError";
    this.statusCode = statusCode;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const rule = ALLOWED_TYPES[ext];

    if (!rule || !rule.mimeTypes.includes(file.mimetype)) {
      return cb(
        new FileValidationError(
          "Unsupported file type. Only PDF, DOC, DOCX, JPG, JPEG, and PNG files are allowed.",
          400
        )
      );
    }

    cb(null, true);
  },
});

/**
 * Runs Multer single-file upload and validates file existence, size, and binary signature.
 */
function uploadAndValidateDocument(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            success: false,
            message: "File size exceeds the 10 MB maximum limit.",
          });
        }
        return res.status(400).json({
          success: false,
          message: "Invalid file upload request.",
        });
      }
      return next(err);
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No file uploaded. Provide a document in the 'file' field.",
      });
    }

    if (!req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Uploaded file is empty.",
      });
    }

    const ext = path.extname(req.file.originalname || "").toLowerCase();
    const rule = ALLOWED_TYPES[ext];

    if (!rule || !rule.verifySignature(req.file.buffer)) {
      return res.status(400).json({
        success: false,
        message:
          "File signature verification failed. The file content does not match its declared type.",
      });
    }

    req.file.sanitizedName = sanitizeFileName(req.file.originalname);
    next();
  });
}

module.exports = {
  MAX_FILE_SIZE,
  uploadAndValidateDocument,
};
