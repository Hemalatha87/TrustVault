const mongoose = require("mongoose");

const accessHistorySchema = new mongoose.Schema(
  {
    document: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      required: [true, "Document reference is required."],
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    visitorType: {
      type: String,
      enum: ["owner", "recipient", "link_visitor"],
      required: true,
    },
    action: {
      type: String,
      enum: {
        values: ["view", "download"],
        message: "Action must be either 'view' or 'download'.",
      },
      required: [true, "Access action is required."],
    },
    share: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Share",
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

accessHistorySchema.index({ document: 1, timestamp: -1 });

module.exports = mongoose.model("AccessHistory", accessHistorySchema);
