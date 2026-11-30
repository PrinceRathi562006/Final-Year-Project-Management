const mongoose = require("mongoose");
const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const requestService = require("../services/requestServices");
const userService = require("../services/userServices");
const notificationService = require("../services/notificationServices");
const Project = require("../models/project");
const User = require("../models/User");
const fs = require("fs");
const path = require("path");

const resolveTeacherFilePath = (storedPath, projectId) => {
  const uploadsRoot = path.resolve(__dirname, "../uploads");
  const projectDirectory = path.resolve(uploadsRoot, "projects", projectId);
  const rawPath = String(storedPath || "");
  const candidate = path.resolve(rawPath);
  const isInside = (directory, target) => target.startsWith(`${directory}${path.sep}`);
  if (isInside(projectDirectory, candidate)) return candidate;
  const pathParts = rawPath.split(/[\\/]+/).filter(Boolean);
  const uploadsIndex = pathParts.map((part) => part.toLowerCase()).lastIndexOf("uploads");
  if (uploadsIndex >= 0 && uploadsIndex < pathParts.length - 1) {
    const fallback = path.resolve(uploadsRoot, ...pathParts.slice(uploadsIndex + 1));
    if (isInside(uploadsRoot, fallback)) return fallback;
  }
  return null;
};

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

const updateAssignedProjectDeadline = asyncHandler(async (req, res, next) => {
  const { projectId } = req.params;
  const { deadline } = req.body;
  if (!mongoose.isValidObjectId(projectId)) return next(new ErrorHandler("Please provide a valid project ID", 400));
  const project = await Project.findById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!["pending", "approved"].includes(project.status)) {
    return next(new ErrorHandler("Deadlines can only be set for pending or approved projects", 400));
  }
  const assignedStudent = await User.exists({ _id: project.student, role: "Student", supervisor: req.user._id });
  if (!assignedStudent) return next(new ErrorHandler("You can only update deadlines for your assigned students", 403));
  if (deadline === null || deadline === "") project.deadline = undefined;
  else {
    const parsedDate = new Date(deadline);
    if (Number.isNaN(parsedDate.getTime())) return next(new ErrorHandler("Please provide a valid project deadline", 400));
    project.deadline = parsedDate;
  }
  await project.save();
  await project.populate("student", "name email department");
  res.status(200).json({ success: true, data: { project }, message: "Project deadline updated successfully" });
});

const getAssignedFiles = asyncHandler(async (req, res) => {
  const students = await User.find({ role: "Student", supervisor: req.user._id }).select("_id").lean();
  const studentIds = students.map((student) => student._id);
  const projects = studentIds.length ? await Project.find({ student: { $in: studentIds } })
    .select("student title files")
    .populate("student", "name email department")
    .sort({ updatedAt: -1 })
    .lean() : [];
  const files = projects.flatMap((project) => (project.files || []).map((file) => ({
    _id: file._id,
    originalName: file.originalName || "Project file",
    fileType: file.fileType || "application/octet-stream",
    uploadedAt: file.uploadedAt || null,
    projectId: project._id,
    projectTitle: project.title,
    student: project.student ? { _id: project.student._id, name: project.student.name, email: project.student.email, department: project.student.department } : null,
  })));
  files.sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));
  res.status(200).json({ success: true, data: { files, total: files.length } });
});

const getAssignedFileResource = async (req) => {
  const { projectId, fileId } = req.params;
  if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(fileId)) {
    throw new ErrorHandler("Invalid project or file ID", 400);
  }
  const project = await Project.findById(projectId).select("student files").lean();
  if (!project) throw new ErrorHandler("Project not found", 404);
  const assignedStudent = await User.exists({ _id: project.student, role: "Student", supervisor: req.user._id });
  if (!assignedStudent) throw new ErrorHandler("You can only access files from your assigned students", 403);
  const file = (project.files || []).find((item) => String(item._id) === fileId);
  if (!file) throw new ErrorHandler("Project file not found", 404);
  const filePath = resolveTeacherFilePath(file.fileUrl, projectId);
  if (!filePath) throw new ErrorHandler("Invalid project file location", 400);
  try {
    await fs.promises.access(filePath, fs.constants.R_OK);
  } catch {
    throw new ErrorHandler("The stored project file is unavailable", 404);
  }
  return { file, filePath };
};

const safeDownloadName = (file) => path.basename(String(file.originalName || "project-file").replace(/\\/g, "/"))
  .replace(/["\r\n]/g, "_");

const downloadAssignedFile = asyncHandler(async (req, res) => {
  const { file, filePath } = await getAssignedFileResource(req);
  const downloadName = safeDownloadName(file);
  return res.download(filePath, downloadName);
});

const viewAssignedFile = asyncHandler(async (req, res, next) => {
  const { file, filePath } = await getAssignedFileResource(req);
  const extension = path.extname(file.originalName || "").toLowerCase();
  const previewTypes = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".txt": "text/plain; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
  };
  const contentType = previewTypes[extension];
  if (!contentType) return next(new ErrorHandler("Inline preview is not available for this format. Download the file to open it.", 415));
  const downloadName = safeDownloadName(file);
  res.type(contentType);
  res.set("Content-Disposition", `inline; filename="${downloadName}"`);
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");
  return res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) next(error);
  });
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

module.exports = { getDashboard, getAssignedStudents, updateAssignedProjectDeadline, getAssignedFiles, downloadAssignedFile, viewAssignedFile, getPendingRequests, getRequestHistory, respondToRequest };
