const mongoose = require("mongoose");
const announcementSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  message: { type: String, required: true, trim: true, maxlength: 3000 },
  audience: { type: [String], enum: ["Student", "Teacher", "Admin"], default: ["Student", "Teacher"] },
  published: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
announcementSchema.index({ published: 1, createdAt: -1 });
module.exports = mongoose.models.Announcement || mongoose.model("Announcement", announcementSchema);
