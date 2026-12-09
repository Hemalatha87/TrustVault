const mongoose = require("mongoose");

const auditEventSchema = new mongoose.Schema(
  {
    actorId: { type: String, required: true, immutable: true, index: true },
    actorType: { type: String, enum: ["user", "public_link"], required: true, immutable: true },
    action: {
      type: String,
      enum: ["LOGIN", "UPLOAD", "SHARE", "REVOKE", "VIEW", "DOWNLOAD"],
      required: true,
      immutable: true,
    },
    documentId: { type: mongoose.Schema.Types.ObjectId, default: null, immutable: true, index: true },
    documentOwnerId: { type: mongoose.Schema.Types.ObjectId, default: null, immutable: true, index: true },
    timestamp: { type: Date, required: true, immutable: true },
    sequence: { type: Number, required: true, unique: true, immutable: true },
    previousHash: { type: String, required: true, immutable: true },
    eventHash: { type: String, required: true, unique: true, immutable: true },
    details: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
  },
  { versionKey: false, strict: "throw" }
);

function rejectMutation() {
  throw new Error("Audit events are append-only and cannot be changed or deleted.");
}

for (const operation of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"]) {
  auditEventSchema.pre(operation, rejectMutation);
}
for (const operation of ["deleteOne", "deleteMany", "findOneAndDelete"]) {
  auditEventSchema.pre(operation, rejectMutation);
}
auditEventSchema.pre("save", function preventExistingEventEdits() {
  if (!this.isNew) rejectMutation();
});

module.exports = mongoose.model("AuditEvent", auditEventSchema);
