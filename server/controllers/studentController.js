const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const fs = require("fs");
const path = require("path");
const User = require("../models/User.js");
const Project = require("../models/project.js");
const Notification = require("../models/notification.js");
const projectService = require("../services/projectServices.js");
const requestService = require("../services/requestServices.js");
const notificationService = require("../services/notificationServices.js");
const mongoose = require("mongoose");
const Deadline = require("../models/deadline.js");
const { deleteCloudFile, isConfigured } = require("../services/cloudStorageService.js");
const { streamCloudFile, isSafeInlinePreview } = require("../utils/fileDelivery.js");
const MeetingRequest = require("../models/meetingRequest.js");

const isProjectStudent = (project, studentId) =>
  String(project.student?._id || project.student) === String(studentId) ||
  (project.teamMembers || []).some((member) => String(member?._id || member) === String(studentId));

const resolveProjectFilePath = (storedPath, projectId) => {
  const uploadsRoot = path.resolve(__dirname, "../uploads");
  const projectDirectory = path.resolve(uploadsRoot, "projects", projectId);
  const isInside = (directory, candidate) =>
    candidate.startsWith(`${directory}${path.sep}`);
  const rawPath = String(storedPath || "");
  const filePath = path.resolve(rawPath);

  // Current files are stored under uploads/projects/<projectId>/.
  if (isInside(projectDirectory, filePath)) return filePath;
  // Older files may have been stored directly in uploads/.
  if (path.dirname(filePath) === uploadsRoot) return filePath;

  // Older records can contain a path relative to the app root or a path saved
  // with a different working directory. Rebuild it from the uploads segment,
  // while still constraining the result to this server's uploads directory.
  const pathParts = rawPath.split(/[\\/]+/).filter(Boolean);
  const uploadsIndex = pathParts
    .map((part) => part.toLowerCase())
    .lastIndexOf("uploads");
  if (uploadsIndex >= 0 && uploadsIndex < pathParts.length - 1) {
    const relativeUploadPath = pathParts.slice(uploadsIndex + 1).join(path.sep);
    const normalizedPath = path.resolve(uploadsRoot, relativeUploadPath);
    if (isInside(uploadsRoot, normalizedPath)) return normalizedPath;
  }

  return null;
};

const getStudentProject = asyncHandler(async (req, res, next) => {
  const studentId = req.user._id;
  const projects = await projectService.getProjectsByStudent(studentId);
  const project = req.query.projectId
    ? projects.find((entry) => String(entry._id) === String(req.query.projectId)) || null
    : projects[0] || null;

  if (!project) {
    return res.status(200).json({
      success: true,
      data: { project: null, projects: [] },
      message: "No project found for this student",
    });
  }
  await project.populate("files.uploadedBy", "name rollNo");
  res.status(200).json({
    success: true,
    data: { project, projects },
  });
});

const getStudentProjects = asyncHandler(async (req, res) => {
  const projects = await projectService.getProjectsByStudent(req.user._id);
  await Promise.all(projects.map((project) => project.populate("files.uploadedBy", "name rollNo")));
  res.status(200).json({ success: true, data: { projects } });
});

const submitProposal = asyncHandler(async (req, res, next) => {
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
  const studentId = req.user._id;
  if (!title || title.length > 200 || !description || description.length > 2000) {
    return next(new ErrorHandler("Provide a title (up to 200 characters) and description (up to 2000 characters)", 400));
  }

  const supervisorId = req.body.supervisorId;
  if (!supervisorId || !mongoose.isValidObjectId(supervisorId)) return next(new ErrorHandler("Choose a supervisor for this proposal", 400));
  const supervisor = await User.findOne({ _id: supervisorId, role: "Teacher" }).select("_id");
  if (!supervisor) return next(new ErrorHandler("Choose a valid supervisor", 400));

  const existingProject = await Project.findOne({ student: studentId, team: null, supervisor: supervisorId, status: { $in: ["pending", "approved"] } });
  if (existingProject) return next(new ErrorHandler("You already have an active proposal with this supervisor. Choose another supervisor.", 409));

  const projectData = {
    student: studentId,
    title,
    description,
    supervisor: supervisorId,
  };
  const project = await projectService.createProject(projectData);

  await User.updateOne({ _id: studentId, $or: [{ project: null }, { project: { $exists: false } }] }, { $set: { project: project._id } });

  res.status(201).json({
    success: true,
    data: { project },
    message: "Project propsal submitted successfully",
  });
});

const uploadFiles = asyncHandler(async (req, res, next) => {
  const { projectId } = req.params;
  const studentId = req.user._id;
  const project = await projectService.getProjectById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!isProjectStudent(project, studentId)) {
    return next(
      new ErrorHandler("Not authorized to upload files to this project", 403),
    );
  }

  if (!req.files || req.files.length === 0) {
    return next(new ErrorHandler("No files uploaded", 400));
  }

  if (!isConfigured()) return next(new ErrorHandler("Cloud file storage is not configured. Set the Cloudinary credentials on the server.", 503));
  const categories = Array.isArray(req.body.categories) ? req.body.categories : req.body.categories ? [req.body.categories] : [];
  const uploadFilesWithCategories = req.files.map((file, index) => ({ ...file, category: categories[index] || "other", uploadedBy: studentId }));

  const updatedProject = await projectService.addFilesToProject(
    projectId,
    uploadFilesWithCategories,
  );
  await updatedProject.populate("files.uploadedBy", "name rollNo");

  res.status(200).json({
    success: true,
    message: "File uploaded successfully",
    data: { project: updatedProject },
  });
});

const getProjectFile = asyncHandler(async (req, res, next) => {
  const { projectId, fileId } = req.params;
  const studentId = req.user._id;
  const project = await projectService.getProjectById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!isProjectStudent(project, studentId)) {
    return next(
      new ErrorHandler("You are not authorized to view this project file", 403),
    );
  }

  const projectFile = project.files.id(fileId);
  if (!projectFile) {
    return next(new ErrorHandler("Project file not found", 404));
  }

  if (projectFile.storageProvider === "cloudinary" || /^https:\/\//i.test(projectFile.fileUrl)) {
    try { await streamCloudFile(res, { ...projectFile.toObject(), originalName: projectFile.originalName }, "inline"); }
    catch { return next(new ErrorHandler("The stored project file is unavailable", 404)); }
    return;
  }

  const filePath = resolveProjectFilePath(projectFile.fileUrl, projectId);
  if (!filePath) {
    return next(new ErrorHandler("Invalid project file location", 400));
  }

  try {
    await fs.promises.access(filePath, fs.constants.R_OK);
  } catch {
    return next(
      new ErrorHandler("The stored project file is unavailable", 404),
    );
  }

  if (!isSafeInlinePreview(projectFile)) {
    return res.download(filePath, path.basename(projectFile.originalName || filePath));
  }
  const previewTypes = { ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp" };
  res.type(previewTypes[path.extname(projectFile.originalName || "").toLowerCase()]);
  res.set("Content-Disposition", `inline; filename="${path.basename(projectFile.originalName || "project-file").replace(/["\r\n]/g, "_")}"`);
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");
  return res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) next(error);
  });
});

const downloadFile = asyncHandler(async (req, res, next) => {
  const { projectId, fileId } = req.params;
  const studentId = req.user._id;
  const project = await projectService.getProjectById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!isProjectStudent(project, studentId)) {
    return next(new ErrorHandler("You are not authorized to download files from this project", 403));
  }

  const projectFile = project.files.id(fileId);
  if (!projectFile) {
    return next(new ErrorHandler("Project file not found", 404));
  }

  if (projectFile.storageProvider === "cloudinary" || /^https:\/\//i.test(projectFile.fileUrl)) {
    try { await streamCloudFile(res, { ...projectFile.toObject(), originalName: projectFile.originalName }, "attachment"); }
    catch { return next(new ErrorHandler("The stored project file is unavailable", 404)); }
    return;
  }

  const filePath = resolveProjectFilePath(projectFile.fileUrl, projectId);
  if (!filePath && projectFile.storageProvider !== "cloudinary") {
    return next(new ErrorHandler("Invalid project file location", 400));
  }

  try {
    await fs.promises.access(filePath, fs.constants.R_OK);
  } catch {
    return next(new ErrorHandler("The stored project file is unavailable", 404));
  }

  return res.download(filePath, path.basename(projectFile.originalName || filePath), (error) => {
    if (error && !res.headersSent) next(error);
  });
});

const deleteProjectFile = asyncHandler(async (req, res, next) => {
  const { projectId, fileId } = req.params;
  const studentId = req.user._id;
  const project = await projectService.getProjectById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!isProjectStudent(project, studentId)) {
    return next(
      new ErrorHandler(
        "You are not authorized to delete files from this project",
        403,
      ),
    );
  }

  const projectFile = project.files.id(fileId);
  if (!projectFile) {
    return next(new ErrorHandler("Project file not found", 404));
  }
  const isUploader = String(projectFile.uploadedBy || "") === String(studentId);
  const isIndividualOwner = !project.team && String(project.student?._id || project.student) === String(studentId);
  const Team = require("../models/team.js");
  const isTeamLeader = project.team && await Team.exists({ _id: project.team, leader: studentId });
  if (!isUploader && !isIndividualOwner && !isTeamLeader) return next(new ErrorHandler("Only the file uploader or team leader can delete this file", 403));
  const hasNewerVersion = project.files.some((entry) => entry.category === projectFile.category
    && entry.originalName.toLowerCase() === projectFile.originalName.toLowerCase()
    && Number(entry.version || 1) > Number(projectFile.version || 1));
  if (hasNewerVersion) return next(new ErrorHandler("Previous file versions are kept in the project history", 409));

  if (projectFile.storageProvider === "cloudinary" || projectFile.cloudinaryPublicId) {
    await deleteCloudFile({ publicId: projectFile.cloudinaryPublicId, resourceType: projectFile.cloudinaryResourceType || "raw" });
  } else {
    const filePath = resolveProjectFilePath(projectFile.fileUrl, projectId);
    if (!filePath) return next(new ErrorHandler("Invalid project file location", 400));
    try { await fs.promises.unlink(filePath); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }

  project.files.pull(fileId);
  await project.save();

  return res.status(200).json({
    success: true,
    message: "Project file deleted successfully",
    data: { project },
  });
});

const getAvailableSupervisors = asyncHandler(async (req, res, next) => {
  const supervisors = await User.find({ role: "Teacher" })
    .select("name email department experties")
    .lean();
  // lean() -> for data read only purpose

  res.status(200).json({
    success: true,
    data: { supervisors },
    message: "Available supervisors fetched successfully",
  });
});

const getSupervisor = asyncHandler(async (req, res, next) => {
  const studentId = req.user._id;
  const student = await User.findById(studentId).populate(
    "supervisor",
    "name email department experties",
  );

  if (!student) {
    return next(new ErrorHandler("Student not found", 404));
  }

  if (!student.supervisor) {
    return res.status(200).json({
      success: true,
      data: { supervisor: null },
      message: "No supervisor assigned yet",
    });
  }

  res.status(200).json({
    success: true,
    data: { supervisor: student.supervisor },
  });
});

const requestSupervisor = asyncHandler(async (req, res, next) => {
  const { teacherId, message } = req.body;
  const studentId = req.user._id;

  const student = await User.findById(studentId);

  if (!student) {
    return next(new ErrorHandler("Student not found", 404));
  }

  if (!teacherId || !mongoose.isValidObjectId(teacherId)) {
    return next(new ErrorHandler("Please select a valid supervisor", 400));
  }

  if (student.supervisor) {
    return next(
      new ErrorHandler("You already have a supervisor assigned", 400),
    );
  }

  const existingProject = await projectService.getProjectByStudent(studentId);
  if (!existingProject || existingProject.status === "rejected") {
    return next(new ErrorHandler("Submit an active project proposal before requesting a supervisor", 400));
  }

  const supervisor = await User.findById(teacherId);
  if (!supervisor || supervisor.role !== "Teacher") {
    return next(new ErrorHandler("Invalid supervisor selected.", 400));
  }

  const requestData = {
    student: studentId,
    supervisor: teacherId,
    message,
  };

  const cleanMessage = typeof message === "string" ? message.trim() : "";
  if (!cleanMessage || cleanMessage.length > 250) {
    return next(new ErrorHandler("Please provide a message between 1 and 250 characters", 400));
  }
  const request = await requestService.createRequest({ ...requestData, message: cleanMessage });

  try {
    await notificationService.notifyUser(
      teacherId,
      `${student.name} has requested ${supervisor.name} as their supervisor.`,
      "request",
      "/teacher/requests",
      "medium",
    );
  } catch (error) {
    console.error("Supervisor request notification failed:", error.message);
  }

  return res.status(201).json({
    success: true,
    data: { request },
    message: "Supervisor request sent successfully",
  });
});

const getSupervisorRequest = asyncHandler(async (req, res) => {
  const request = await requestService.getStudentPendingRequest(req.user._id);
  res.status(200).json({ success: true, data: { request } });
});

const getDashboardStats = asyncHandler(async (req, res, next) => {
  const studentId = req.user._id;
  const projects = await Project.find({ $or: [{ student: studentId }, { teamMembers: studentId }] })
    .sort({ createdAt: -1 }).populate("supervisor", "name").lean();
  const project = projects[0] || null;

  const now = new Date();
  const deadlineFilter = { dueDate: { $gte: now }, $or: [{ project: null }] };
  if (project?._id) deadlineFilter.$or.push({ project: project._id });
  const scheduledDeadlines = await Deadline.find(deadlineFilter)
    .select("name dueDate project")
    .sort({ dueDate: 1 })
    .limit(4)
    .lean();
  const upcomingDeadlines = scheduledDeadlines.map((deadline) => ({
    _id: deadline._id,
    title: deadline.name,
    deadline: deadline.dueDate,
  }));
  projects.filter((item) => item.deadline && new Date(item.deadline) >= now)
    .forEach((item) => upcomingDeadlines.push({ _id: `${item._id}-deadline`, title: item.title, deadline: item.deadline }));
  upcomingDeadlines.sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  upcomingDeadlines.splice(3);

  const topNotifications = await Notification.find({ user: studentId })
    .populate("user", "name")
    .sort({ createdAt: -1 })
    .limit(3)
    .lean();

  const feedbackCreatedAt = (item) => item.createdAt || item._id?.getTimestamp?.() || 0;
  const feedbackNotifications =
    project?.feedback && project?.feedback.length > 0
      ? [...project.feedback].reverse()
          .sort((a, b) => new Date(feedbackCreatedAt(b)) - new Date(feedbackCreatedAt(a)))
          .slice(0, 2)
      : [];

  const supervisorName = project?.supervisor?.name || null;

  res.status(200).json({
    success: true,
    message: "Dashboard stats fetched successfully",
    data: {
      project,
      projects,
      upcomingDeadlines,
      topNotifications,
      feedbackNotifications,
      supervisorName,
    }
  })
});

const getStudentNotifications = asyncHandler(async (req, res) => {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50).lean(),
    Notification.countDocuments({ user: req.user._id, isRead: false }),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      notifications,
      unreadCount,
    },
  });
});

const getFeedback = asyncHandler(async (req, res, next) => {
  const { projectId } = req.params;
  const studentId = req.user._id;

  const project = await projectService.getProjectById(projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!isProjectStudent(project, studentId)) {
    return next(new ErrorHandler("Not authorized to view feedback for this project", 403));
  }

  await project.populate("feedback.supervisorId", "name email");
  const feedbackDate = (note) => note.createdAt || note._id?.getTimestamp?.() || 0;
  const sortedFeedback = [...project.feedback].sort((a, b) =>
    new Date(feedbackDate(b)) - new Date(feedbackDate(a)),
  );

  res.status(200).json({
    success: true,
    data: {
      feedback: sortedFeedback,
      project: { _id: project._id, title: project.title },
    },
  })
})

const requestMeeting = asyncHandler(async (req, res, next) => {
  const requestedAt = new Date(req.body.requestedAt);
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  if (!req.body.requestedAt || Number.isNaN(requestedAt.getTime()) || requestedAt <= new Date()) return next(new ErrorHandler("Choose a meeting time in the future", 400));
  if (message.length > 500) return next(new ErrorHandler("Meeting note cannot exceed 500 characters", 400));
  const student = await User.findById(req.user._id).populate("supervisor", "name email");
  const project = req.body.projectId
    ? await Project.findOne({ _id: req.body.projectId, $or: [{ student: student._id }, { teamMembers: student._id }] })
    : await projectService.getProjectByStudent(student._id);
  if (!project || !["pending", "approved"].includes(project.status)) return next(new ErrorHandler("An active project is required to request a meeting", 400));
  const supervisorId = project.supervisor || student?.supervisor?._id;
  if (!supervisorId) return next(new ErrorHandler("Choose a supervisor before requesting a meeting", 400));
  const request = await MeetingRequest.create({ student: student._id, supervisor: supervisorId, project: project._id, requestedAt, message });
  try {
    await notificationService.notifyUser(supervisorId, `${student.name} requested a project meeting for ${requestedAt.toLocaleString()}.`, "meeting", "/teacher/meetings", "medium");
  } catch (error) { console.error("Meeting request notification failed:", error.message); }
  res.status(201).json({ success: true, data: { request }, message: "Meeting request sent to your supervisor" });
});

const getStudentMeetings = asyncHandler(async (req, res) => {
  const meetings = await MeetingRequest.find({ student: req.user._id }).populate("supervisor", "name email").populate("project", "title").sort({ requestedAt: 1 }).lean();
  res.status(200).json({ success: true, data: { meetings } });
});

const respondToTeacherMeeting = asyncHandler(async (req, res, next) => {
  const { meetingId } = req.params;
  const { action } = req.body;
  const responseMessage = typeof req.body.responseMessage === "string" ? req.body.responseMessage.trim() : "";
  if (!mongoose.isValidObjectId(meetingId)) return next(new ErrorHandler("Invalid meeting invitation", 400));
  if (!["accepted", "rejected"].includes(action)) return next(new ErrorHandler("Choose whether to accept or decline", 400));
  if (responseMessage.length > 500) return next(new ErrorHandler("Response note cannot exceed 500 characters", 400));
  const meeting = await MeetingRequest.findOneAndUpdate(
    { _id: meetingId, student: req.user._id, direction: "teacher_to_student", status: "pending" },
    { $set: { status: action, responseMessage, respondedAt: new Date() } },
    { new: true, runValidators: true },
  ).populate("supervisor", "name email").populate("project", "title");
  if (!meeting) return next(new ErrorHandler("Pending teacher meeting invitation not found", 404));
  const message = `${req.user.name} ${action === "accepted" ? "accepted" : "declined"} the meeting invitation for ${new Date(meeting.startAt || meeting.requestedAt).toLocaleString()}.${responseMessage ? ` ${responseMessage}` : ""}`;
  try { await notificationService.notifyUser(meeting.supervisor._id, message, "meeting", "/teacher/meetings", "medium"); }
  catch (error) { console.error("Meeting response notification failed:", error.message); }
  sendProjectEmail(meeting.supervisor, `Meeting invitation ${action}`, message, "/teacher/meetings").catch((error) => console.error("Meeting response email failed:", error.message));
  res.status(200).json({ success: true, data: { meeting }, message: `Meeting ${action}` });
});

module.exports = {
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
  getDashboardStats,
  getStudentNotifications,
  getFeedback,
  requestMeeting,
  getStudentMeetings,
  respondToTeacherMeeting,
};
