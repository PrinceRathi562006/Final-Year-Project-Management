const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const userServices = require("../services/userServices");
const projectServices = require("../services/projectServices");
const mongoose = require("mongoose");
const Project = require("../models/project");
const Deadline = require("../models/deadline");
const Notification = require("../models/notification");
const { sendProjectEmail } = require("../services/projectEmailService");
const fs = require("fs");
const path = require("path");
const { streamCloudFile, isSafeInlinePreview } = require("../utils/fileDelivery");

const publicUser = (user) => {
  const result = user.toObject ? user.toObject() : { ...user };
  delete result.password;
  delete result.resetPasswordToken;
  delete result.resetPasswordExpires;
  return result;
};
const createStudent = asyncHandler(async (req, res, next) => {
  const { name, email, password, department, rollNo } = req.body;

  if (!name || !email || !password || !department || !rollNo) {
    return next(new ErrorHandler("Please provide name, roll number, email, password and department", 400));
  }

  const user = await userServices.createUser({
    name,
    email,
    password,
    department,
    rollNo: String(rollNo).trim().toUpperCase(),
    role: "Student",
  });
  const safeUser = publicUser(user);
  res.status(201).json({
    success: true,
    message: "Student created successfully",
    data: { user: safeUser },
  })
});

const updateStudent = asyncHandler(async (req, res, next) => {
    const { id } = req.params;
    const existingUser = await userServices.getUserById(id);

    if (!existingUser) {
        return next(new ErrorHandler("Student not found", 404));
    }
    if (existingUser.role !== "Student") {
        return next(new ErrorHandler("User is not a student", 400));
    }

    const updatedData = {};
    for (const field of ["name", "email", "department", "rollNo"]) {
      if (req.body[field] !== undefined) {
        updatedData[field] = field === "rollNo" ? String(req.body[field]).trim().toUpperCase() : req.body[field];
      }
    }
    if (!Object.keys(updatedData).length) return next(new ErrorHandler("Provide at least one field to update", 400));

    const user = await userServices.updateUser(id, updatedData);
    res.status(200).json({
        success: true,
        message: "Student updated successfully",
        data: { user },
    });
});

const deleteStudent = asyncHandler(async (req, res, next) => {
    const { id } = req.params;
    const user = await userServices.getUserById(id);
    if(!user){
        return next(new ErrorHandler("Student not found", 404));
    }
    if(user.role !== "Student"){
        return next(new ErrorHandler("User is not a student", 400));
    }

    await userServices.deleteUser(id);

    res.status(200).json({
        success: true,
        message: "Student deleted successfully",
    })
});

const createTeacher = asyncHandler(async (req, res, next) => {
  const { name, email, password, department, maxStudents, experties } = req.body;
  const normalizedExperties = Array.isArray(experties)
    ? experties.map((item) => String(item).trim()).filter(Boolean)
    : typeof experties === "string"
      ? experties.split(",").map((item) => item.trim()).filter(Boolean)
      : [];

  if (
    !name ||
    !email ||
    !password ||
    !department ||
    maxStudents === undefined || maxStudents === "" ||
    !Number.isInteger(Number(maxStudents)) || Number(maxStudents) < 1 ||
    normalizedExperties.length === 0
  ) {
    return next(new ErrorHandler("Please provide all required fields", 400));
  }

  const user = await userServices.createUser({
    name,
    email,
    password,
    department,
    maxStudents,
    experties: normalizedExperties,
    role: "Teacher",
  });
  const safeUser = publicUser(user);
  res.status(201).json({
    success: true,
    message: "Teacher created successfully",
    data: { user: safeUser },
  });
});

const updateTeacher = asyncHandler(async (req, res, next) => {
    const { id } = req.params;
    const existingUser = await userServices.getUserById(id);

    if (!existingUser) {
        return next(new ErrorHandler("Teacher not found", 404));
    }
    if (existingUser.role !== "Teacher") {
        return next(new ErrorHandler("User is not a teacher", 400));
    }

    const updatedData = {};
    for (const field of ["name", "email", "department", "maxStudents", "experties"]) {
      if (req.body[field] !== undefined) {
        updatedData[field] = req.body[field];
      }
    }
    if (updatedData.experties !== undefined) {
      updatedData.experties = Array.isArray(updatedData.experties)
        ? updatedData.experties.map((item) => String(item).trim()).filter(Boolean)
        : String(updatedData.experties).split(",").map((item) => item.trim()).filter(Boolean);
      if (!updatedData.experties.length) return next(new ErrorHandler("Provide at least one area of expertise", 400));
    }
    if (updatedData.maxStudents !== undefined && (!Number.isInteger(Number(updatedData.maxStudents)) || Number(updatedData.maxStudents) < 1)) {
      return next(new ErrorHandler("Maximum students must be a positive whole number", 400));
    }
    if (updatedData.maxStudents !== undefined) {
      const assignedCount = await User.countDocuments({ role: "Student", supervisor: existingUser._id });
      if (Number(updatedData.maxStudents) < assignedCount) return next(new ErrorHandler(`Maximum students cannot be lower than the ${assignedCount} currently assigned`, 400));
      updatedData.maxStudents = Number(updatedData.maxStudents);
    }
    if (!Object.keys(updatedData).length) return next(new ErrorHandler("Provide at least one field to update", 400));

    const user = await userServices.updateUser(id, updatedData);
    res.status(200).json({
        success: true,
        message: "Teacher updated successfully",
        data: { user },
    });
});

const deleteTeacher = asyncHandler(async (req, res, next) => {
    const { id } = req.params;
    const user = await userServices.getUserById(id);
    if(!user){
        return next(new ErrorHandler("Teacher not found", 404));
    }
    if(user.role !== "Teacher"){
        return next(new ErrorHandler("User is not a teacher", 400));
    }

    await userServices.deleteUser(id);

    res.status(200).json({
        success: true,
        message: "Teacher deleted successfully",
    })
});

const getAllUsers = asyncHandler(async (req, res, next) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const result = await userServices.getAllUsers({ page, limit });
    res.status(200).json({
        success: true,
        message: "Users fetched successfully",
        data: result,
    });
});

const assignSupervisor = asyncHandler(async (req, res, next) => {
  const { studentId } = req.params;
  const { supervisorId } = req.body;

  if (!mongoose.isValidObjectId(studentId)) {
    return next(new ErrorHandler("Please provide a valid student ID", 400));
  }
  if (supervisorId && !mongoose.isValidObjectId(supervisorId)) {
    return next(new ErrorHandler("Please provide a valid supervisor ID", 400));
  }

  const result = await userServices.assignSupervisor(studentId, supervisorId || null);
  res.status(200).json({
    success: true,
    message: supervisorId ? "Supervisor assigned successfully" : "Supervisor removed successfully",
    data: result,
  });
});
const getAllProject = asyncHandler(async (req, res) => {
  const projects = await projectServices.getAllProjects();
  res.status(200).json({ success: true, data: { projects }, message: "Projects fetched successfully" });
});

const getAdminProjectFile = asyncHandler(async (req, res, next) => {
  const project = await Project.findById(req.params.projectId);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  const file = project.files.id(req.params.fileId);
  if (!file) return next(new ErrorHandler("Project file not found", 404));
  const forceDownload = req.query.download === "1";
  if (file.storageProvider === "cloudinary" || file.cloudinaryPublicId) {
    try { await streamCloudFile(res, file.toObject(), forceDownload ? "attachment" : "inline"); }
    catch { return next(new ErrorHandler("The stored project file is unavailable", 404)); }
    return;
  }
  const uploadsRoot = path.resolve(__dirname, "../uploads");
  const storedPath = String(file.fileUrl || "");
  const normalized = path.resolve(storedPath);
  const pathParts = storedPath.split(/[\\/]+/).filter(Boolean);
  const uploadsIndex = pathParts.map((part) => part.toLowerCase()).lastIndexOf("uploads");
  const localPath = normalized.startsWith(`${uploadsRoot}${path.sep}`)
    ? normalized
    : uploadsIndex >= 0 ? path.resolve(uploadsRoot, ...pathParts.slice(uploadsIndex + 1)) : null;
  if (!localPath || !localPath.startsWith(`${uploadsRoot}${path.sep}`)) return next(new ErrorHandler("Invalid project file location", 400));
  try { await fs.promises.access(localPath, fs.constants.R_OK); }
  catch { return next(new ErrorHandler("The stored project file is unavailable", 404)); }
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");
  if (forceDownload || !isSafeInlinePreview(file)) return res.download(localPath, file.originalName || "project-file");
  res.set("Content-Disposition", `inline; filename="${String(file.originalName || "project-file").replace(/[\r\n"\\]/g, "_")}"`);
  res.type(({ ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp" })[path.extname(file.originalName || "").toLowerCase()]);
  return res.sendFile(localPath);
});

const updateProjectStatus = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { status } = req.body;
  const remarks = typeof req.body.remarks === "string" ? req.body.remarks.trim() : "";
  if (!mongoose.isValidObjectId(id)) return next(new ErrorHandler("Please provide a valid project ID", 400));
  if (!["approved", "rejected", "completed"].includes(status)) return next(new ErrorHandler("Status must be approved, rejected, or completed", 400));
  if (remarks.length > 750) return next(new ErrorHandler("Review remarks cannot exceed 750 characters", 400));
  if (status === "rejected" && !remarks) return next(new ErrorHandler("Add a reason when requesting project changes", 400));
  const updates = { status, remarks: status === "rejected" ? remarks : "" };
  const project = await Project.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true }).populate("student", "name email").populate("teamMembers", "name email").populate("supervisor", "name email");
  if (!project) return next(new ErrorHandler("Project not found", 404));
  project.activity.push({ actor: req.user._id, action: "Project status changed", details: `Status set to ${status}${remarks ? `: ${remarks}` : ""}` });
  await project.save();
  const projectStudents = project.teamMembers?.length ? project.teamMembers : (project.student?._id ? [project.student] : []);
  if (projectStudents.length) {
    const message = status === "rejected"
      ? `Your project proposal '${project.title}' needs changes. ${remarks}`
      : `Your project proposal '${project.title}' was ${status}.`;
    await Promise.all(projectStudents.map(async (student) => {
      try {
        await Notification.create({ user: student._id, message, type: status === "rejected" ? "rejection" : "approval", link: status === "rejected" ? "/student/submit-proposal" : "/student", priority: "medium" });
      } catch (notificationError) {
        console.error("Project status notification failed:", notificationError.message);
      }
      if (["approved", "rejected"].includes(status)) sendProjectEmail(student, status === "approved" ? "Your project proposal was approved" : "Changes requested on your project proposal", message, status === "rejected" ? "/student/submit-proposal" : "/student")
        .catch((emailError) => console.error("Project status email failed:", emailError.message));
    }));
  }
  res.status(200).json({ success: true, data: { project }, message: `Project ${status} successfully` });
});

const updateProjectDeadline = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { deadline } = req.body;
  if (!mongoose.isValidObjectId(id)) return next(new ErrorHandler("Please provide a valid project ID", 400));
  const project = await Project.findById(id);
  if (!project) return next(new ErrorHandler("Project not found", 404));
  if (!["pending", "approved"].includes(project.status)) {
    return next(new ErrorHandler("Deadlines can only be set for pending or approved projects", 400));
  }
  if (deadline === null || deadline === "") project.deadline = undefined;
  else {
    const parsedDate = new Date(deadline);
    if (Number.isNaN(parsedDate.getTime())) return next(new ErrorHandler("Please provide a valid project deadline", 400));
    project.deadline = parsedDate;
  }
  await project.save();
  project.activity.push({ actor: req.user._id, action: "Deadline updated", details: project.deadline ? project.deadline.toISOString() : "Deadline removed" });
  await project.save();
  await project.populate("student", "name email department");
  await project.populate("supervisor", "name email");
  res.status(200).json({ success: true, data: { project }, message: "Project deadline updated successfully" });
});

const getDashboardStats = asyncHandler(async (req, res) => {
  const [students, teachers, projects, pendingProjects, assignedStudents, upcomingDeadlines] = await Promise.all([
    User.countDocuments({ role: "Student" }), User.countDocuments({ role: "Teacher" }), Project.countDocuments(),
    Project.countDocuments({ status: "pending" }), User.countDocuments({ role: "Student", supervisor: { $ne: null } }),
    Deadline.countDocuments({ dueDate: { $gte: new Date() } }),
  ]);
  res.status(200).json({ success: true, data: { stats: { students, teachers, projects, pendingProjects, assignedStudents, unassignedStudents: Math.max(0, students - assignedStudents), upcomingDeadlines } } });
});

const getDeadlines = asyncHandler(async (req, res) => {
  const deadlines = await Deadline.find().populate("project", "title").populate("createdBy", "name").sort({ dueDate: 1, createdAt: -1 });
  res.status(200).json({ success: true, data: { deadlines } });
});

const createDeadline = asyncHandler(async (req, res, next) => {
  const { name, dueDate, projectId } = req.body;
  const cleanName = typeof name === "string" ? name.trim() : "";
  const parsedDate = new Date(dueDate);
  if (!cleanName || cleanName.length > 100 || !dueDate || Number.isNaN(parsedDate.getTime())) return next(new ErrorHandler("Provide a title (up to 100 characters) and a valid due date", 400));
  let project = null;
  if (projectId) {
    if (!mongoose.isValidObjectId(projectId)) return next(new ErrorHandler("Invalid project ID", 400));
    project = await Project.findById(projectId);
    if (!project) return next(new ErrorHandler("Project not found", 404));
  }
  const deadline = await Deadline.create({ name: cleanName, dueDate: parsedDate, project: project?._id || null, createdBy: req.user._id });
  res.status(201).json({ success: true, data: { deadline }, message: "Deadline created successfully" });
});

const deleteDeadline = asyncHandler(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new ErrorHandler("Invalid deadline ID", 400));
  const deadline = await Deadline.findByIdAndDelete(req.params.id);
  if (!deadline) return next(new ErrorHandler("Deadline not found", 404));
  res.status(200).json({ success: true, message: "Deadline deleted successfully" });
});

const updateDeadline = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { name, dueDate, projectId } = req.body;
  if (!mongoose.isValidObjectId(id)) return next(new ErrorHandler("Invalid deadline ID", 400));
  const updates = {};
  if (name !== undefined) {
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!cleanName || cleanName.length > 100) return next(new ErrorHandler("Deadline title must contain 1 to 100 characters", 400));
    updates.name = cleanName;
  }
  if (dueDate !== undefined) {
    const parsedDate = new Date(dueDate);
    if (Number.isNaN(parsedDate.getTime())) return next(new ErrorHandler("Provide a valid due date", 400));
    updates.dueDate = parsedDate;
  }
  if (projectId !== undefined) {
    if (projectId === null || projectId === "") updates.project = null;
    else {
      if (!mongoose.isValidObjectId(projectId)) return next(new ErrorHandler("Invalid project ID", 400));
      const project = await Project.findById(projectId);
      if (!project) return next(new ErrorHandler("Project not found", 404));
      updates.project = project._id;
    }
  }
  if (!Object.keys(updates).length) return next(new ErrorHandler("Provide at least one field to update", 400));
  const deadline = await Deadline.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true }).populate("project", "title");
  if (!deadline) return next(new ErrorHandler("Deadline not found", 404));
  res.status(200).json({ success: true, data: { deadline }, message: "Deadline updated successfully" });
});

module.exports = { createStudent, updateStudent, deleteStudent, createTeacher, updateTeacher, deleteTeacher, getAllUsers, assignSupervisor, getAllProject, getAdminProjectFile, updateProjectStatus, updateProjectDeadline, getDashboardStats, getDeadlines, createDeadline, updateDeadline, deleteDeadline };
