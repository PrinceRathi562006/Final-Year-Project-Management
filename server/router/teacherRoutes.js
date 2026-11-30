const express = require("express");
const { isAuthenticated, isAuthorized } = require("../middlewares/authMiddleware");
const { getDashboard, getAssignedStudents, updateAssignedProjectDeadline, getAssignedFiles, downloadAssignedFile, viewAssignedFile, getPendingRequests, getRequestHistory, respondToRequest } = require("../controllers/teacherController");

const router = express.Router();
router.use(isAuthenticated, isAuthorized("Teacher"));
router.get("/dashboard", getDashboard);
router.get("/students", getAssignedStudents);
router.patch("/projects/:projectId/deadline", updateAssignedProjectDeadline);
router.get("/files", getAssignedFiles);
router.get("/projects/:projectId/files/:fileId/download", downloadAssignedFile);
router.get("/projects/:projectId/files/:fileId/view", viewAssignedFile);
router.get("/requests", getPendingRequests);
router.get("/requests/history", getRequestHistory);
router.patch("/requests/:requestId", respondToRequest);

module.exports = router;
