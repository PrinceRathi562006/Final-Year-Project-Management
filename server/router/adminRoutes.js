const express = require("express");
const {
  createStudent,
  updateStudent,
  deleteStudent,
  deleteTeacher,
  updateTeacher,
  createTeacher,
  getAllUsers,
  assignSupervisor,
  getAllProject,
  getAdminProjectFile,
  updateProjectStatus,
  updateProjectDeadline,
  getDashboardStats,
  getDeadlines,
  createDeadline,
  updateDeadline,
  deleteDeadline,
} = require("../controllers/adminController.js");
// const multer = require("multer");
const {
  isAuthenticated,
  isAuthorized,
} = require("../middlewares/authMiddleware.js");

const router = express.Router();
const teams = require("../controllers/teamController.js");
router.get("/groups", isAuthenticated, isAuthorized("Admin"), teams.listTeams);
router.get("/group-categories", isAuthenticated, isAuthorized("Admin"), teams.listGroupCategories);
router.post("/group-categories/:categoryId/subcategories", isAuthenticated, isAuthorized("Admin"), teams.createGroupSubcategory);
router.post("/group-categories", isAuthenticated, isAuthorized("Admin"), teams.createGroupCategory);
router.patch("/group-categories/:categoryId", isAuthenticated, isAuthorized("Admin"), teams.updateGroupCategory);
router.delete("/group-categories/:categoryId", isAuthenticated, isAuthorized("Admin"), teams.deleteGroupCategory);
router.post("/groups", isAuthenticated, isAuthorized("Admin"), teams.adminCreateTeam);
router.patch("/groups/:id", isAuthenticated, isAuthorized("Admin"), teams.adminUpdateTeam);
router.patch("/groups/:id/review", isAuthenticated, isAuthorized("Admin"), teams.reviewTeam);
router.post("/groups/:id/invites", isAuthenticated, isAuthorized("Admin"), teams.inviteStudent);

router.post(
  "/create-student",
  isAuthenticated,
  isAuthorized("Admin"),
  createStudent,
);

router.put(
  "/update-student/:id",
  isAuthenticated,
  isAuthorized("Admin"),
  updateStudent,
);

router.get("/dashboard-stats", isAuthenticated, isAuthorized("Admin"), getDashboardStats);
router.get("/projects", isAuthenticated, isAuthorized("Admin"), getAllProject);
router.get("/projects/:projectId/files/:fileId", isAuthenticated, isAuthorized("Admin"), getAdminProjectFile);
router.patch("/projects/:id/status", isAuthenticated, isAuthorized("Admin"), updateProjectStatus);
router.patch("/projects/:id/deadline", isAuthenticated, isAuthorized("Admin"), updateProjectDeadline);
router.get("/deadlines", isAuthenticated, isAuthorized("Admin"), getDeadlines);
router.post("/deadlines", isAuthenticated, isAuthorized("Admin"), createDeadline);
router.patch("/deadlines/:id", isAuthenticated, isAuthorized("Admin"), updateDeadline);
router.delete("/deadlines/:id", isAuthenticated, isAuthorized("Admin"), deleteDeadline);

router.delete(
  "/delete-student/:id",
  isAuthenticated,
  isAuthorized("Admin"),
  deleteStudent,
);

router.post(
  "/create-teacher",
  isAuthenticated,
  isAuthorized("Admin"),
  createTeacher,
);

router.put(
  "/update-teacher/:id",
  isAuthenticated,
  isAuthorized("Admin"),
  updateTeacher,
);

router.delete(
  "/delete-teacher/:id",
  isAuthenticated,
  isAuthorized("Admin"),
  deleteTeacher,
);

router.get(
  "/users",
  isAuthenticated,
  isAuthorized("Admin"),
  getAllUsers,
);

router.put(
  "/assign-supervisor/:studentId",
  isAuthenticated,
  isAuthorized("Admin"),
  assignSupervisor,
);

module.exports = router;
