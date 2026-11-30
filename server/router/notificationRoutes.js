const express = require("express");
const { isAuthenticated } = require("../middlewares/authMiddleware");
const { markNotificationRead, markAllNotificationsRead } = require("../controllers/notificationController");

const router = express.Router();
router.use(isAuthenticated);
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", markNotificationRead);

module.exports = router;
