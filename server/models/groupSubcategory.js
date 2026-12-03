const mongoose = require("mongoose");

const groupSubcategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  normalizedName: { type: String, required: true, lowercase: true, trim: true },
  category: { type: mongoose.Schema.Types.ObjectId, ref: "GroupCategory", required: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

groupSubcategorySchema.index({ category: 1, normalizedName: 1 }, { unique: true });
groupSubcategorySchema.pre("validate", function () {
  this.normalizedName = this.name.trim().toLocaleLowerCase("en");
});

module.exports = mongoose.models.GroupSubcategory || mongoose.model("GroupSubcategory", groupSubcategorySchema);
