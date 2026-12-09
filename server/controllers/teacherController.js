const mongoose = require("mongoose");
const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const requestService = require("../services/requestServices");
const userService = require("../services/userServices");
const notificationService = require("../services/notificationServices");
const Project = require("../models/project");
const MeetingRequest = require("../models/meetingRequest");
const { sendProjectEmail } = require("../services/projectEmailService");
const User = require("../models/User");
const fs = require("fs");
const path = require("path");
const { streamCloudFile } = require("../utils/fileDelivery.js");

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
  const [assignedStudents, pendingRequests, directlySupervisedProjects, pendingMeetings, pendingReviews] = await Promise.all([
    User.find({ role: "Student", supervisor: teacherId }).select("name email department createdAt").sort({ updatedAt: -1 }).lean(),
    requestService.getPendingRequests(teacherId),
    Project.find({ team: null, supervisor: teacherId }).select("student").lean(),
    MeetingRequest.countDocuments({ supervisor: teacherId, direction: "student_to_teacher", status: "pending" }),
    Project.countDocuments({ team: null, supervisor: teacherId, status: "pending" }),
  ]);
  const studentMap = new Map(assignedStudents.map((student) => [String(student._id), student]));
  const directStudentIds = [...new Set(directlySupervisedProjects.map((project) => String(project.student)))];
  const directStudents = directStudentIds.length
    ? await User.find({ _id: { $in: directStudentIds }, role: "Student" }).select("name email department createdAt").lean()
    : [];
  directStudents.forEach((student) => studentMap.set(String(student._id), student));
  const students = [...studentMap.values()].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const studentIds = students.map((student) => student._id);
  const projects = studentIds.length ? await Project.find({ team: null, $or: [{ student: { $in: studentIds }, supervisor: null }, { supervisor: teacherId }] })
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
    pendingMeetings,
    activeProjects: projects.filter((project) => ["pending", "approved"].includes(project.status)).length,
    pendingReviews,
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
  const [assignedStudents, supervisedProjects] = await Promise.all([
    User.find({ role: "Student", supervisor: req.user._id }).select("name email department createdAt rollNo team supervisor").sort({ name: 1 }).lean(),
    Project.find({ team: null, supervisor: req.user._id }).select("student title description status deadline files feedback createdAt updatedAt supervisor").lean(),
  ]);
  const studentMap = new Map(assignedStudents.map((student) => [String(student._id), student]));
  const projectStudentIds = [...new Set(supervisedProjects.map((project) => String(project.student)))];
  const additionalStudents = projectStudentIds.length
    ? await User.find({ _id: { $in: projectStudentIds }, role: "Student" }).select("name email department createdAt rollNo team supervisor").lean()
    : [];
  additionalStudents.forEach((student) => studentMap.set(String(student._id), student));
  const students = [...studentMap.values()].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const studentIds = students.map((student) => student._id);
  const projects = studentIds.length ? await Project.find({ student: { $in: studentIds }, team: null, $or: [{ supervisor: req.user._id }, { supervisor: null }] })
    .select("student title description status deadline files feedback createdAt updatedAt supervisor")
    .populate("feedback.supervisorId", "name")
    .sort({ createdAt: -1 })
    .lean() : [];
  const roster = students.flatMap((student) => {
    const studentProjects = projects.filter((project) => String(project.student) === String(student._id));
    if (!studentProjects.length) return [{ ...student, project: null, rosterKey: `${student._id}-none` }];
    return studentProjects.map((project) => {
        const latestFeedback = project.feedback?.length
          ? [...project.feedback].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0]
          : null;
        return {
          ...student,
          rosterKey: `${student._id}-${project._id}`,
          project: {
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
          },
        };
    });
  });
  res.status(200).json({ success: true, data: { students: roster, total: roster.length } });
});

const addProjectFeedback = asyncHandler(async (req, res, next) => {
  const { projectId } = req.params;
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  const type = ["positive", "negative", "general"].includes(req.body.type) ? req.body.type : "general";
  if (!mongoose.isValidObjectId(projectId)) return next(new ErrorHandler("Please provide a valid project ID", 400));
  if (!title || title.length > 120 || !message || message.length > 1000) {
    return next(new ErrorHandler("Feedback needs a title (1–120 characters) and message (1–1000 characters)", 400));
  }
  const project = await Project.findById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  let assignedStudent = await User.findOne({ _id: { $in: [project.student, ...(project.teamMembers || [])] }, role: "Student", supervisor: req.user._id }).select("_id name email");
  if (!assignedStudent && String(project.supervisor || "") === String(req.user._id)) {
    assignedStudent = await User.findById(project.student).select("_id name email");
  }
  if (!assignedStudent) return next(new ErrorHandler("You can only leave feedback for your assigned students", 403));
  project.feedback.push({ supervisorId: req.user._id, type, title, message });
  project.activity.push({ actor: req.user._id, action: "Feedback added", details: title });
  await project.save();
  const feedbackId = project.feedback[project.feedback.length - 1]._id;
  await project.populate("feedback.supervisorId", "name email");
  const feedback = project.feedback.id(feedbackId);
  const feedbackStudents = project.teamMembers?.length
    ? await User.find({ _id: { $in: project.teamMembers }, role: "Student" }).select("_id name email")
    : [assignedStudent];
  await Promise.all(feedbackStudents.map(async (student) => {
    try { await notificationService.notifyUser(student._id, `Your supervisor left feedback on '${project.title}': ${title}`, "feedback", "/student/feedback", "medium"); }
    catch (error) { console.error("Project feedback notification failed:", error.message); }
    sendProjectEmail(student, `New supervisor feedback on ${project.title}`, `${title}\n\n${message}`, "/student/feedback")
      .catch((emailError) => console.error("Project feedback email failed:", emailError.message));
  }));
  res.status(201).json({ success: true, data: { feedback }, message: "Feedback shared with the student" });
});

const getTeacherMeetings = asyncHandler(async (req, res) => {
  const meetings = await MeetingRequest.find({ supervisor: req.user._id }).populate("student", "name email department rollNo").populate("project", "title").sort({ status: 1, requestedAt: 1 }).lean();
  res.status(200).json({ success: true, data: { meetings } });
});

const createTeacherMeetingRequest = asyncHandler(async (req, res, next) => {
  const { studentId, projectId } = req.body;
  const startAt = new Date(req.body.startAt);
  const endAt = new Date(req.body.endAt);
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  const location = typeof req.body.location === "string" ? req.body.location.trim() : "";
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(projectId)) return next(new ErrorHandler("Choose an assigned student and their project", 400));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || startAt <= new Date() || endAt <= startAt || endAt - startAt > 12 * 60 * 60 * 1000) return next(new ErrorHandler("Choose a future meeting date and a valid time range (up to 12 hours)", 400));
  if (message.length > 500) return next(new ErrorHandler("Meeting note cannot exceed 500 characters", 400));
  if (location.length > 300) return next(new ErrorHandler("Meeting location or link cannot exceed 300 characters", 400));
  const [student, project] = await Promise.all([
    User.findOne({ _id: studentId, role: "Student" }).select("_id name email supervisor"),
    Project.findOne({ _id: projectId, team: null, student: studentId }).select("_id title student teamMembers supervisor"),
  ]);
  const projectAssignedToTeacher = project && (String(project.supervisor || "") === String(req.user._id) || (!project.supervisor && String(student?.supervisor || "") === String(req.user._id)));
  if (!student || !projectAssignedToTeacher) return next(new ErrorHandler("You can only invite a student assigned to you for one of your projects", 403));
  const request = await MeetingRequest.create({ student: studentId, supervisor: req.user._id, project: projectId, requestedAt: startAt, startAt, endAt, direction: "teacher_to_student", message, location });
  const timeZone = process.env.REMINDER_TIMEZONE || "Asia/Kolkata";
  const time = `${startAt.toLocaleString("en-IN", { timeZone })} to ${endAt.toLocaleString("en-IN", { timeZone })} (${timeZone})`;
  const notificationMessage = `${req.user.name} invited you to meet about '${project.title}' on ${time}.${location ? ` Location/link: ${location}.` : ""}${message ? ` ${message}` : ""}`;
  try { await notificationService.notifyUser(student._id, notificationMessage, "meeting", "/student/meetings", "medium"); }
  catch (error) { console.error("Meeting invitation notification failed:", error.message); }
  sendProjectEmail(student, `Meeting invitation: ${project.title}`, notificationMessage, "/student/meetings")
    .catch((error) => console.error("Meeting invitation email failed:", error.message));
  res.status(201).json({ success: true, data: { meeting: request }, message: "Meeting invitation sent" });
});

const respondToMeeting = asyncHandler(async (req, res, next) => {
  const { meetingId } = req.params;
  const { action } = req.body;
  const responseMessage = typeof req.body.responseMessage === "string" ? req.body.responseMessage.trim() : "";
  if (!mongoose.isValidObjectId(meetingId)) return next(new ErrorHandler("Invalid meeting request", 400));
  if (!["accepted", "rejected"].includes(action)) return next(new ErrorHandler("Choose accept or decline", 400));
  if (responseMessage.length > 500) return next(new ErrorHandler("Response note cannot exceed 500 characters", 400));
  const request = await MeetingRequest.findOneAndUpdate(
    { _id: meetingId, supervisor: req.user._id, direction: { $ne: "teacher_to_student" }, status: "pending" },
    { $set: { status: action, responseMessage, respondedAt: new Date() } },
    { new: true, runValidators: true },
  ).populate("student", "name email").populate("project", "title");
  if (!request) return next(new ErrorHandler("Meeting request not found or already answered", 404));
  try {
    await notificationService.notifyUser(request.student._id, `${req.user.name} ${action === "accepted" ? "accepted" : "declined"} your meeting request for ${new Date(request.requestedAt).toLocaleString()}.${responseMessage ? ` ${responseMessage}` : ""}`, "meeting", "/student/meetings", "medium");
  } catch (error) { console.error("Meeting response notification failed:", error.message); }
  res.status(200).json({ success: true, data: { meeting: request }, message: `Meeting request ${action}` });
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
  const assignedStudent = String(project.supervisor || "") === String(req.user._id) || await User.exists({ _id: { $in: [project.student, ...(project.teamMembers || [])] }, role: "Student", supervisor: req.user._id });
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

const reviewAssignedProject = asyncHandler(async (req, res, next) => {
  const { projectId } = req.params;
  const status = req.body.status;
  const remarks = typeof req.body.remarks === "string" ? req.body.remarks.trim() : "";
  if (!mongoose.isValidObjectId(projectId)) return next(new ErrorHandler("Please provide a valid project ID", 400));
  if (!["approved", "rejected", "completed"].includes(status)) return next(new ErrorHandler("Choose a valid project status", 400));
  if (remarks.length > 750) return next(new ErrorHandler("Review notes cannot exceed 750 characters", 400));
  if (status === "rejected" && !remarks) return next(new ErrorHandler("Add a reason when requesting changes", 400));
  const project = await Project.findOne({ _id: projectId, team: null }).populate("student", "name email");
  if (!project) return next(new ErrorHandler("Project not found", 404));
  const authorized = String(project.supervisor || "") === String(req.user._id) || await User.exists({ _id: project.student?._id || project.student, role: "Student", supervisor: req.user._id });
  if (!authorized) return next(new ErrorHandler("You can only review individual proposals assigned to you", 403));
  project.status = status;
  project.remarks = status === "rejected" ? remarks : "";
  project.activity.push({ actor: req.user._id, action: "Project status changed", details: `Status set to ${status}${remarks ? `: ${remarks}` : ""}` });
  await project.save();
  const message = status === "rejected"
    ? `Your project proposal '${project.title}' needs changes. ${remarks}`
    : `Your project proposal '${project.title}' was ${status}.`;
  try { await notificationService.notifyUser(project.student._id || project.student, message, status === "rejected" ? "rejection" : "approval", "/student/submit-proposal", "medium"); }
  catch (error) { console.error("Project review notification failed:", error.message); }
  sendProjectEmail(project.student, status === "approved" ? "Project proposal approved" : "Project proposal update", message, "/student/submit-proposal")
    .catch((error) => console.error("Project review email failed:", error.message));
  res.status(200).json({ success: true, data: { project }, message: `Project ${status}` });
});

const getAssignedFiles = asyncHandler(async (req, res) => {
  const students = await User.find({ role: "Student", supervisor: req.user._id }).select("_id").lean();
  const studentIds = students.map((student) => student._id);
  const projects = await Project.find({ $or: [{ student: { $in: studentIds } }, { teamMembers: { $in: studentIds } }, { team: { $ne: null }, supervisor: req.user._id }] })
    .select("student teamMembers title files")
    .populate("student", "name email department")
    .populate("files.uploadedBy", "name rollNo")
    .sort({ updatedAt: -1 })
    .lean();
  const files = projects.flatMap((project) => (project.files || []).map((file) => ({
    _id: file._id,
    originalName: file.originalName || "Project file",
    fileType: file.fileType || "application/octet-stream",
    uploadedAt: file.uploadedAt || null,
    projectId: project._id,
    projectTitle: project.title,
    category: file.category || "other",
    version: file.version || 1,
    uploadedBy: file.uploadedBy ? { name: file.uploadedBy.name, rollNo: file.uploadedBy.rollNo } : null,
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
  const project = await Project.findById(projectId).select("student teamMembers supervisor files").lean();
  if (!project) throw new ErrorHandler("Project not found", 404);
  const assignedStudent = String(project.supervisor || "") === String(req.user._id) || await User.exists({ _id: { $in: [project.student, ...(project.teamMembers || [])] }, role: "Student", supervisor: req.user._id });
  if (!assignedStudent) throw new ErrorHandler("You can only access files from your assigned students", 403);
  const file = (project.files || []).find((item) => String(item._id) === fileId);
  if (!file) throw new ErrorHandler("Project file not found", 404);
  if (file.storageProvider === "cloudinary" || /^https:\/\//i.test(file.fileUrl)) return { file, filePath: null };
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
  if (!filePath) {
    try { await streamCloudFile(res, { ...file, originalName: downloadName }, "attachment"); }
    catch { throw new ErrorHandler("The stored project file is unavailable", 404); }
    return;
  }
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
  };
  const contentType = previewTypes[extension];
  if (!contentType) return next(new ErrorHandler("Inline preview is not available for this format. Download the file to open it.", 415));
  const downloadName = safeDownloadName(file);
  if (!filePath) {
    try { await streamCloudFile(res, { ...file, fileType: contentType, originalName: downloadName }, "inline"); }
    catch { return next(new ErrorHandler("The stored project file is unavailable", 404)); }
    return;
  }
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

module.exports = { getDashboard, getAssignedStudents, updateAssignedProjectDeadline, reviewAssignedProject, addProjectFeedback, getTeacherMeetings, createTeacherMeetingRequest, respondToMeeting, getAssignedFiles, downloadAssignedFile, viewAssignedFile, getPendingRequests, getRequestHistory, respondToRequest };
