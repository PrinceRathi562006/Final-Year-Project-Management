const mongoose = require("mongoose");

const groupCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

groupCategorySchema.add({ normalizedName: { type: String, required: true, lowercase: true, trim: true } });
groupCategorySchema.index({ normalizedName: 1 }, { unique: true });
groupCategorySchema.pre("validate", function () {
  this.normalizedName = this.name.trim().toLocaleLowerCase("en");
});

module.exports = mongoose.models.GroupCategory || mongoose.model("GroupCategory", groupCategorySchema);
