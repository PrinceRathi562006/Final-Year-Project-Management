const mongoose = require("mongoose");
const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const Notification = require("../models/notification");

const markNotificationRead = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return next(new ErrorHandler("Invalid notification ID", 400));
  const notification = await Notification.findOneAndUpdate(
    { _id: id, user: req.user._id },
    { $set: { isRead: true } },
    { new: true },
  );
  if (!notification) return next(new ErrorHandler("Notification not found", 404));
  res.status(200).json({ success: true, data: { notification }, message: "Notification marked as read" });
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany({ user: req.user._id, isRead: false }, { $set: { isRead: true } });
  res.status(200).json({ success: true, data: { modifiedCount: result.modifiedCount }, message: "All notifications marked as read" });
});

module.exports = { markNotificationRead, markAllNotificationsRead };
