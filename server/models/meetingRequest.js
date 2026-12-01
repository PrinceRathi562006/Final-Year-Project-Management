const mongoose = require("mongoose");

const meetingRequestSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  supervisor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  requestedAt: { type: Date, required: true, index: true },
  startAt: { type: Date, default: null },
  endAt: { type: Date, default: null },
  direction: { type: String, enum: ["student_to_teacher", "teacher_to_student"], default: "student_to_teacher", index: true },
  message: { type: String, trim: true, maxlength: 500, default: "" },
  location: { type: String, trim: true, maxlength: 300, default: "" },
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending", index: true },
  responseMessage: { type: String, trim: true, maxlength: 500, default: "" },
  respondedAt: Date,
}, { timestamps: true });

module.exports = mongoose.models.MeetingRequest || mongoose.model("MeetingRequest", meetingRequestSchema);
