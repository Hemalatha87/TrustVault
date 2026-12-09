const mongoose = require("mongoose");

const auditChainStateSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "global" },
    sequence: { type: Number, required: true, default: 0 },
    lastHash: { type: String, required: true, default: "0".repeat(64) },
  },
  { versionKey: false }
);

module.exports = mongoose.model("AuditChainState", auditChainStateSchema);
