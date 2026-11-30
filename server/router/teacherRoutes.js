const express = require("express");
const { isAuthenticated, isAuthorized } = require("../middlewares/authMiddleware");
const { getDashboard, getAssignedStudents, updateAssignedProjectDeadline, addProjectFeedback, getTeacherMeetings, respondToMeeting, getAssignedFiles, downloadAssignedFile, viewAssignedFile, getPendingRequests, getRequestHistory, respondToRequest } = require("../controllers/teacherController");

const router = express.Router();
const teams = require("../controllers/teamController.js");
router.get("/groups", isAuthenticated, isAuthorized("Teacher"), teams.listTeams);
router.post("/groups", isAuthenticated, isAuthorized("Teacher"), teams.adminCreateTeam);
router.patch("/groups/:id", isAuthenticated, isAuthorized("Teacher"), teams.adminUpdateTeam);
router.post("/groups/:id/invites", isAuthenticated, isAuthorized("Teacher"), teams.inviteStudent);
router.patch("/groups/:id/leader", isAuthenticated, isAuthorized("Teacher"), teams.updateLeader);
router.patch("/groups/projects/:projectId/status", isAuthenticated, isAuthorized("Teacher"), teams.reviewTeamProject);
router.use(isAuthenticated, isAuthorized("Teacher"));
router.get("/dashboard", getDashboard);
router.get("/students", getAssignedStudents);
router.patch("/projects/:projectId/deadline", updateAssignedProjectDeadline);
router.post("/projects/:projectId/feedback", addProjectFeedback);
router.get("/meetings", getTeacherMeetings);
router.patch("/meetings/:meetingId", respondToMeeting);
router.get("/files", getAssignedFiles);
router.get("/projects/:projectId/files/:fileId/download", downloadAssignedFile);
router.get("/projects/:projectId/files/:fileId/view", viewAssignedFile);
router.get("/requests", getPendingRequests);
router.get("/requests/history", getRequestHistory);
router.patch("/requests/:requestId", respondToRequest);

module.exports = router;
