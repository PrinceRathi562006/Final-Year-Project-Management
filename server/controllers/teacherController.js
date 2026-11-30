const mongoose = require("mongoose");
const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const requestService = require("../services/requestServices");
const userService = require("../services/userServices");
const notificationService = require("../services/notificationServices");
const Project = require("../models/project");
const User = require("../models/User");

const getDashboard = asyncHandler(async (req, res) => {
  const teacherId = req.user._id;
  const [students, pendingRequests] = await Promise.all([
    User.find({ role: "Student", supervisor: teacherId }).select("name email department createdAt").sort({ updatedAt: -1 }).lean(),
    requestService.getPendingRequests(teacherId),
  ]);
  const studentIds = students.map((student) => student._id);
  const projects = studentIds.length ? await Project.find({ student: { $in: studentIds } })
    .select("student title status deadline files feedback createdAt")
    .populate("student", "name email department")
    .sort({ updatedAt: -1 }).lean() : [];
  const now = new Date();
  const upcomingDeadlines = projects
    .filter((project) => project.deadline && new Date(project.deadline) >= now)
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
    .slice(0, 4);
  const stats = {
    assignedStudents: students.length,
    studentCapacity: Number(req.user.maxStudents) || 0,
    pendingRequests: pendingRequests.length,
    activeProjects: projects.filter((project) => ["pending", "approved"].includes(project.status)).length,
    sharedFiles: projects.reduce((sum, project) => sum + (project.files?.length || 0), 0),
  };
  res.status(200).json({ success: true, data: { stats, students: students.slice(0, 5), projects: projects.slice(0, 5), upcomingDeadlines } });
});

const getPendingRequests = asyncHandler(async (req, res) => {
  const requests = await requestService.getPendingRequests(req.user._id);
  const studentIds = requests.map((request) => request.student?._id).filter(Boolean);
  const projects = studentIds.length ? await Project.find({ student: { $in: studentIds } }).select("student title description status deadline").sort({ createdAt: -1 }).lean() : [];
  const projectByStudent = new Map();
  projects.forEach((project) => projectByStudent.set(String(project.student), project));
  const enrichedRequests = requests.map((request) => ({ ...request.toObject(), project: projectByStudent.get(String(request.student?._id)) || null }));
  res.status(200).json({ success: true, data: { requests: enrichedRequests } });
});

const getRequestHistory = asyncHandler(async (req, res) => {
  const requests = await requestService.getRequestHistory(req.user._id);
  res.status(200).json({ success: true, data: { requests } });
});

const getAssignedStudents = asyncHandler(async (req, res) => {
  const students = await User.find({ role: "Student", supervisor: req.user._id })
    .select("name email department createdAt")
    .sort({ name: 1 })
    .lean();
  const studentIds = students.map((student) => student._id);
  const projects = studentIds.length ? await Project.find({ student: { $in: studentIds } })
    .select("student title description status deadline files feedback createdAt updatedAt")
    .populate("feedback.supervisorId", "name")
    .sort({ createdAt: -1 })
    .lean() : [];
  const latestProjectByStudent = new Map();
  for (const project of projects) {
    const studentId = String(project.student);
    if (!latestProjectByStudent.has(studentId)) latestProjectByStudent.set(studentId, project);
  }
  const roster = students.map((student) => {
    const project = latestProjectByStudent.get(String(student._id));
    const latestFeedback = project?.feedback?.length
      ? [...project.feedback].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0]
      : null;
    return {
      ...student,
      project: project ? {
        _id: project._id,
        title: project.title,
        description: project.description,
        status: project.status,
        deadline: project.deadline,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        fileCount: project.files?.length || 0,
        feedbackCount: project.feedback?.length || 0,
        latestFeedback,
      } : null,
    };
  });
  res.status(200).json({ success: true, data: { students: roster, total: roster.length } });
});

const respondToRequest = asyncHandler(async (req, res, next) => {
  const { requestId } = req.params;
  const { action } = req.body;
  if (!mongoose.isValidObjectId(requestId)) return next(new ErrorHandler("Invalid request ID", 400));
  if (!["accept", "reject"].includes(action)) return next(new ErrorHandler("Action must be accept or reject", 400));

  const session = await mongoose.startSession();
  let request;
  try {
    await session.withTransaction(async () => {
      request = await requestService.respondToRequest(requestId, req.user._id, action === "accept" ? "accepted" : "rejected", session);
      if (!request) throw new ErrorHandler("This request is no longer pending or does not belong to you", 409);
      if (action === "accept") {
        await userService.assignSupervisor(request.student._id, req.user._id, { session, returnUpdated: false });
        await requestService.resolveOtherStudentRequests(request.student._id, request._id, session);
      }
    });
  } finally {
    await session.endSession();
  }

  try {
    await notificationService.notifyUser(
      request.student._id,
      action === "accept" ? `${req.user.name} accepted your supervisor request.` : `${req.user.name} declined your supervisor request.`,
      action === "accept" ? "approval" : "rejection",
      "/student/supervisor",
      action === "accept" ? "medium" : "low",
    );
  } catch (error) {
    console.error("Supervisor response notification failed:", error.message);
  }

  res.status(200).json({ success: true, data: { request }, message: `Request ${action}ed successfully` });
});

module.exports = { getDashboard, getAssignedStudents, getPendingRequests, getRequestHistory, respondToRequest };
