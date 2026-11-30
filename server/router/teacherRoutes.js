const express = require("express");
const { isAuthenticated, isAuthorized } = require("../middlewares/authMiddleware");
const { getDashboard, getAssignedStudents, getPendingRequests, getRequestHistory, respondToRequest } = require("../controllers/teacherController");

const router = express.Router();
router.use(isAuthenticated, isAuthorized("Teacher"));
router.get("/dashboard", getDashboard);
router.get("/students", getAssignedStudents);
router.get("/requests", getPendingRequests);
router.get("/requests/history", getRequestHistory);
router.patch("/requests/:requestId", respondToRequest);

module.exports = router;
