const express = require("express");
const {
  getStudentProject,
  getStudentProjects,
  submitProposal,
  uploadFiles,
  getProjectFile,
  downloadFile,
  deleteProjectFile,
  getAvailableSupervisors,
  getSupervisor,
  requestSupervisor,
  getSupervisorRequest,
  getFeedback,
  getDashboardStats,
  getStudentNotifications,
  requestMeeting,
  getStudentMeetings,
  respondToTeacherMeeting,
} = require("../controllers/studentController.js");
const {
  isAuthenticated,
  isAuthorized,
} = require("../middlewares/authMiddleware.js");
const { upload, handleUploadError, validateUploadedFileSignatures } = require("../middlewares/upload.js");

const router = express.Router();
const teams = require("../controllers/teamController.js");
router.get("/groups", isAuthenticated, isAuthorized("Student"), teams.listTeams);
router.post("/groups", isAuthenticated, isAuthorized("Student"), teams.createTeam);
router.patch("/groups/:id/resubmit", isAuthenticated, isAuthorized("Student"), teams.resubmitTeamForReview);
router.post("/groups/:id/invites", isAuthenticated, isAuthorized("Student"), teams.inviteStudent);
router.patch("/groups/:id/invites/respond", isAuthenticated, isAuthorized("Student"), teams.respondInvite);
router.patch("/groups/:id/leader", isAuthenticated, isAuthorized("Student"), teams.updateLeader);
router.post("/groups/:id/proposal", isAuthenticated, isAuthorized("Student"), teams.submitTeamProposal);

router.get(
  "/projects",
  isAuthenticated,
  isAuthorized("Student"),
  getStudentProjects,
);

router.get(
  "/project",
  isAuthenticated,
  isAuthorized("Student"),
  getStudentProject,
);

router.post(
  "/project-proposal",
  isAuthenticated,
  isAuthorized("Student"),
  submitProposal,
);

router.get(
  "/supervisor-request",
  isAuthenticated,
  isAuthorized("Student"),
  getSupervisorRequest,
);

router.post(
  "/upload/:projectId",
  isAuthenticated,
  isAuthorized("Student"),
  upload.array("files", 10),
  handleUploadError,
  validateUploadedFileSignatures,
  uploadFiles,
);

router.get(
  "/project/:projectId/files/:fileId",
  isAuthenticated,
  isAuthorized("Student"),
  getProjectFile,
);

router.get(
  "/project/:projectId/files/:fileId/download",
  isAuthenticated,
  isAuthorized("Student"),
  downloadFile,
);

router.delete(
  "/project/:projectId/files/:fileId",
  isAuthenticated,
  isAuthorized("Student"),
  deleteProjectFile,
);

router.get(
  "/fetch-supervisors",
  isAuthenticated,
  isAuthorized("Student"),
  getAvailableSupervisors,
);

router.get(
  "/supervisor",
  isAuthenticated,
  isAuthorized("Student"),
  getSupervisor,
);

router.post(
  "/request-supervisor",
  isAuthenticated,
  isAuthorized("Student"),
  requestSupervisor,
);

router.get(
  "/feedback/:projectId",
  isAuthenticated,
  isAuthorized("Student"),
  getFeedback,
);

router.get("/meetings", isAuthenticated, isAuthorized("Student"), getStudentMeetings);
router.post("/meetings", isAuthenticated, isAuthorized("Student"), requestMeeting);
router.patch("/meetings/:meetingId", isAuthenticated, isAuthorized("Student"), respondToTeacherMeeting);

router.get(
  "/fetch-dashboard-stats",
  isAuthenticated,
  isAuthorized("Student"),
  getDashboardStats,
);

router.get(
  "/notifications",
  isAuthenticated,
  isAuthorized("Student"),
  getStudentNotifications,
);

module.exports = router;
