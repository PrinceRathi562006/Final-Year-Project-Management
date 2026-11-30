const mongoose = require("mongoose");

const meetingRequestSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  supervisor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  requestedAt: { type: Date, required: true, index: true },
  message: { type: String, trim: true, maxlength: 500, default: "" },
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending", index: true },
  responseMessage: { type: String, trim: true, maxlength: 500, default: "" },
  respondedAt: Date,
}, { timestamps: true });

module.exports = mongoose.models.MeetingRequest || mongoose.model("MeetingRequest", meetingRequestSchema);
