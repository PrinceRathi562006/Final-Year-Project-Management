const mongoose = require("mongoose");

const groupCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

groupCategorySchema.add({ normalizedName: { type: String, required: true, lowercase: true, trim: true } });
groupCategorySchema.index({ normalizedName: 1 }, { unique: true });
groupCategorySchema.pre("validate", function (next) {
  this.normalizedName = this.name.trim().toLocaleLowerCase("en");
  next();
});

module.exports = mongoose.models.GroupCategory || mongoose.model("GroupCategory", groupCategorySchema);
