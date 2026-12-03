const mongoose = require("mongoose");
const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  category: { type: mongoose.Schema.Types.ObjectId, ref: "GroupCategory", default: null },
  subcategory: { type: mongoose.Schema.Types.ObjectId, ref: "GroupSubcategory", default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  leader: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  invites: [{ student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, status: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" }, createdAt: { type: Date, default: Date.now } }],
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" },
  remarks: { type: String, trim: true, maxlength: 750, default: "" },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });
teamSchema.index({ members: 1 });
module.exports = mongoose.models.Team || mongoose.model("Team", teamSchema);
