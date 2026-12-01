const mongoose = require("mongoose");
const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const Team = require("../models/team");
const User = require("../models/User");
const Project = require("../models/project");
const Notification = require("../models/notification");
const { sendProjectEmail } = require("../services/projectEmailService");

const teamDetails = (query) => query
  .populate({ path: "members", select: "name email rollNo department supervisor", populate: { path: "supervisor", select: "name email department" } })
  .populate("leader", "name email rollNo")
  .populate("createdBy", "name email rollNo")
  .populate("invites.student", "name email rollNo")
  .populate("reviewedBy", "name email")
  .populate({ path: "project", populate: [{ path: "supervisor", select: "name email" }, { path: "student", select: "name email rollNo" }, { path: "teamMembers", select: "name email rollNo" }] });

const listTeams = asyncHandler(async (req, res) => {
  const query = {};
  if (req.user.role === "Student") query.members = req.user._id;
  if (req.user.role === "Teacher") {
    const studentIds = await User.find({ role: "Student", supervisor: req.user._id }).distinct("_id");
    const projectIds = await Project.find({ team: { $ne: null }, supervisor: req.user._id }).distinct("_id");
    query.$or = [{ members: { $in: studentIds } }, { project: { $in: projectIds } }];
  }
  const teams = await teamDetails(Team.find(query).sort({ updatedAt: -1 }));
  const invitations = req.user.role === "Student"
    ? await teamDetails(Team.find({ "invites.student": req.user._id, "invites.status": "pending" }))
    : [];
  res.json({ success: true, data: { teams, invitations } });
});

const createTeam = asyncHandler(async (req, res, next) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 100) return next(new ErrorHandler("Team name must be 1 to 100 characters", 400));
  if (req.user.team) return next(new ErrorHandler("Leave your current team before creating another", 409));
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
  if (Boolean(title) !== Boolean(description) || title.length > 200 || description.length > 2000) return next(new ErrorHandler("Enter both a project title and description, within the character limits", 400));
  const supervisorId = req.body.supervisorId || null;
  if (title && supervisorId && !(await User.exists({ _id: supervisorId, role: "Teacher" }))) return next(new ErrorHandler("Select a valid supervisor", 400));
  const team = await Team.create({ name, createdBy: req.user._id, leader: req.user._id, members: [req.user._id], status: "pending" });
  await User.findByIdAndUpdate(req.user._id, { team: team._id });
  if (title) {
    const project = await Project.create({ student: req.user._id, team: team._id, teamMembers: [req.user._id], supervisor: supervisorId, title, description, status: "pending" });
    team.project = project._id;
    await team.save();
  }
  res.status(201).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) } });
});

const inviteStudent = asyncHandler(async (req, res, next) => {
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if ((team.status || "approved") !== "approved") return next(new ErrorHandler("This group needs approval before inviting members", 409));
  if (String(team.createdBy) !== String(req.user._id) && req.user.role !== "Admin") return next(new ErrorHandler("Only the group creator can invite members", 403));
  const rollNo = typeof req.body.rollNo === "string" ? req.body.rollNo.trim().toUpperCase() : "";
  const student = await User.findOne({ rollNo, role: "Student" });
  if (!student) return next(new ErrorHandler("No student found with that roll number", 404));
  if (team.members.some((id) => String(id) === String(student._id)) || team.invites.some((item) => String(item.student) === String(student._id) && item.status === "pending")) return next(new ErrorHandler("Student is already in this group or has a pending invitation", 409));
  if (student.team) return next(new ErrorHandler("Student already belongs to a group", 409));
  team.invites.push({ student: student._id });
  await team.save();
  await Notification.create({ user: student._id, type: "meeting", message: "You have been invited to join " + team.name + ".", link: "/student/groups", priority: "medium" });
  res.status(200).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: "Invitation sent" });
});

const respondInvite = asyncHandler(async (req, res, next) => {
  const action = req.body.action;
  if (!["accept", "decline"].includes(action)) return next(new ErrorHandler("Choose accept or decline", 400));
  if (action === "accept" && req.user.team) return next(new ErrorHandler("Leave your current group before accepting another invitation", 409));
  const team = await Team.findOne({ _id: req.params.id, "invites.student": req.user._id, "invites.status": "pending" });
  if (!team) return next(new ErrorHandler("Pending invitation not found", 404));
  if ((team.status || "approved") !== "approved") return next(new ErrorHandler("This group is not approved yet", 409));
  const invite = team.invites.find((item) => String(item.student) === String(req.user._id) && item.status === "pending");
  invite.status = action === "accept" ? "accepted" : "declined";
  if (action === "accept") team.members.addToSet(req.user._id);
  await team.save();
  if (action === "accept") {
    await User.findByIdAndUpdate(req.user._id, { team: team._id });
    if (team.project) await Project.findByIdAndUpdate(team.project, { $addToSet: { teamMembers: req.user._id } });
  }
  res.json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: action === "accept" ? "You joined the group" : "Invitation declined" });
});

const updateLeader = asyncHandler(async (req, res, next) => {
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if (String(team.createdBy) !== String(req.user._id) && req.user.role !== "Admin") return next(new ErrorHandler("Only the creator can select the team leader", 403));
  if (!team.members.some((id) => String(id) === String(req.body.leaderId))) return next(new ErrorHandler("Leader must be an active group member", 400));
  team.leader = req.body.leaderId;
  if (team.project) {
    await Project.updateOne({ _id: team.project }, { $set: { student: req.body.leaderId, teamMembers: team.members } });
  }
  await team.save();
  res.json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) } });
});

const submitTeamProposal = asyncHandler(async (req, res, next) => {
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if ((team.status || "approved") !== "approved") return next(new ErrorHandler("The group needs approval before submitting its proposal", 409));
  if (String(team.leader) !== String(req.user._id)) return next(new ErrorHandler("Only the selected team leader can submit its proposal", 403));
  if (!title || title.length > 200 || !description || description.length > 2000) return next(new ErrorHandler("Provide a valid project title and description", 400));
  let project = team.project ? await Project.findById(team.project) : null;
  if (project && project.status !== "rejected") return next(new ErrorHandler("This group already has an active project", 409));
  if (!project) project = new Project({ student: team.leader, team: team._id, teamMembers: team.members });
  project.student = team.leader;
  project.team = team._id;
  project.teamMembers = team.members;
  project.title = title;
  project.description = description;
  project.status = "pending";
  project.remarks = "";
  const members = await User.find({ _id: { $in: team.members } }).select("supervisor").lean();
  const supervisors = [...new Set(members.map((member) => String(member.supervisor || "")).filter(Boolean))];
  project.supervisor = supervisors.length === 1 ? supervisors[0] : null;
  await project.save();
  team.project = project._id;
  await team.save();
  res.status(201).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: "Group proposal submitted for review" });
});

const adminCreateTeam = asyncHandler(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  const ids = Array.isArray(req.body.memberIds) ? Array.from(new Set(req.body.memberIds.map(String))) : [];
  if (!name || !ids.length || ids.some((id) => !mongoose.isValidObjectId(id))) return next(new ErrorHandler("Provide a group name and valid student members", 400));
  const studentQuery = { _id: { $in: ids }, role: "Student" };
  if (req.user.role === "Teacher") studentQuery.supervisor = req.user._id;
  const students = await User.find(studentQuery);
  if (students.length !== ids.length || students.some((student) => student.team)) return next(new ErrorHandler("Every selected student must exist and be available", 409));
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
  if (Boolean(title) !== Boolean(description) || title.length > 200 || description.length > 2000) return next(new ErrorHandler("Enter both a project title and description, within the character limits", 400));
  let supervisorId = req.user.role === "Teacher" ? req.user._id : (req.body.supervisorId || null);
  if (title && supervisorId && !(await User.exists({ _id: supervisorId, role: "Teacher" }))) return next(new ErrorHandler("Select a valid supervisor", 400));
  if (title && req.body.deadline && Number.isNaN(new Date(req.body.deadline).getTime())) return next(new ErrorHandler("Select a valid deadline", 400));
  const leaderId = req.body.leaderId || ids[0];
  if (!ids.includes(String(leaderId))) return next(new ErrorHandler("The leader must be one of the selected students", 400));
  const team = await Team.create({ name, createdBy: req.user._id, members: ids, leader: leaderId });
  await User.updateMany({ _id: { $in: ids } }, { team: team._id });
  if (title) {
    const project = await Project.create({ student: leaderId, team: team._id, teamMembers: ids, supervisor: supervisorId, title, description, status: "pending", ...(req.body.deadline ? { deadline: new Date(req.body.deadline) } : {}) });
    team.project = project._id;
    await team.save();
  }
  res.status(201).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) } });
});

const adminUpdateTeam = asyncHandler(async (req, res, next) => {
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if (req.user.role === "Teacher" && String(team.createdBy) !== String(req.user._id) &&
      !(await User.exists({ _id: { $in: team.members }, supervisor: req.user._id })) &&
      !(await Project.exists({ _id: team.project, supervisor: req.user._id }))) {
    return next(new ErrorHandler("You can only manage groups you created or supervise", 403));
  }
  let updatedProject = null;
  let previousStatus = null;
  const name = typeof req.body.name === "string" ? req.body.name.trim() : team.name;
  if (!name || name.length > 100) return next(new ErrorHandler("Group name must be 1 to 100 characters", 400));
  team.name = name;
  if (req.body.leaderId) {
    if (!team.members.some((id) => String(id) === String(req.body.leaderId))) return next(new ErrorHandler("Leader must be a group member", 400));
    team.leader = req.body.leaderId;
  }
  if (req.body.title !== undefined || req.body.description !== undefined) {
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    if (!title || !description) return next(new ErrorHandler("Provide both a project title and description", 400));
    let project = team.project ? await Project.findById(team.project) : null;
    previousStatus = project?.status || null;
    if (!project) project = new Project({ student: team.leader, team: team._id, teamMembers: team.members });
    project.student = team.leader;
    project.team = team._id;
    project.teamMembers = team.members;
    project.title = title;
    project.description = description;
    if (req.body.supervisorId !== undefined) {
      if (req.body.supervisorId && !(await User.exists({ _id: req.body.supervisorId, role: "Teacher" }))) return next(new ErrorHandler("Select a valid supervisor", 400));
      project.supervisor = req.body.supervisorId || null;
    } else if (req.user.role === "Teacher") project.supervisor = req.user._id;
    if (req.body.status !== undefined) {
      if (!["pending", "approved", "rejected", "completed"].includes(req.body.status)) return next(new ErrorHandler("Invalid project status", 400));
      const remarks = typeof req.body.remarks === "string" ? req.body.remarks.trim() : "";
      if (req.body.status === "rejected" && !remarks) return next(new ErrorHandler("Add a reason when requesting changes", 400));
      project.status = req.body.status;
      project.remarks = req.body.status === "rejected" ? remarks : "";
    }
    if (req.body.deadline !== undefined) project.deadline = req.body.deadline ? new Date(req.body.deadline) : undefined;
    await project.save();
    updatedProject = project;
    team.project = project._id;
  }
  await team.save();
  if (updatedProject && (!previousStatus || previousStatus !== updatedProject.status)) {
    const students = await User.find({ _id: { $in: team.members }, role: "Student" }).select("_id name email");
    const message = updatedProject.status === "rejected"
      ? updatedProject.title + " needs changes: " + updatedProject.remarks
      : updatedProject.title + " was " + updatedProject.status + ".";
    await Promise.all(students.map(async (student) => {
      await Notification.create({ user: student._id, type: updatedProject.status === "rejected" ? "rejection" : "approval", message, link: "/student/groups", priority: "medium" }).catch(() => {});
      sendProjectEmail(student, "Group project update", message, "/student/groups").catch(() => {});
    }));
  }
  res.json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) } });
});

const reviewTeamProject = asyncHandler(async (req, res, next) => {
  const status = req.body.status;
  const remarks = typeof req.body.remarks === "string" ? req.body.remarks.trim() : "";
  if (!["approved", "rejected", "completed"].includes(status)) return next(new ErrorHandler("Invalid review status", 400));
  if (status === "rejected" && !remarks) return next(new ErrorHandler("Add a reason when requesting changes", 400));
  const project = await Project.findOne({ _id: req.params.projectId, team: { $ne: null } }).populate("teamMembers", "name email rollNo").populate("student", "name email");
  if (!project) return next(new ErrorHandler("Group project not found", 404));
  if (req.user.role === "Teacher" && String(project.supervisor || "") !== String(req.user._id) && !(await User.exists({ _id: { $in: [project.student._id, ...(project.teamMembers || []).map((member) => member._id)] }, supervisor: req.user._id }))) return next(new ErrorHandler("This group is not assigned to you", 403));
  project.status = status;
  project.remarks = status === "rejected" ? remarks : "";
  await project.save();
  const students = project.teamMembers.length ? project.teamMembers : [project.student];
  const message = status === "rejected" ? project.title + " needs changes: " + remarks : project.title + " was " + status + ".";
  await Promise.all(students.map(async (student) => {
    await Notification.create({ user: student._id || student, type: status === "rejected" ? "rejection" : "approval", message, link: "/student/groups", priority: "medium" }).catch(() => {});
    if (student.email) sendProjectEmail(student, status === "approved" ? "Group project approved" : "Group project update", message, "/student/groups").catch(() => {});
  }));
  res.json({ success: true, data: { project }, message: "Group project " + status });
});

const reviewTeam = asyncHandler(async (req, res, next) => {
  const status = req.body.status;
  const remarks = typeof req.body.remarks === "string" ? req.body.remarks.trim() : "";
  if (!["approved", "rejected"].includes(status)) return next(new ErrorHandler("Choose whether to approve or reject the group", 400));
  if (status === "rejected" && !remarks) return next(new ErrorHandler("Add a reason when rejecting a group", 400));
  if (remarks.length > 750) return next(new ErrorHandler("Review remarks cannot exceed 750 characters", 400));
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if (req.user.role === "Teacher" && String(team.createdBy) !== String(req.user._id) &&
    !(await User.exists({ _id: { $in: team.members }, supervisor: req.user._id })) &&
    !(team.project && await Project.exists({ _id: team.project, supervisor: req.user._id }))) {
    return next(new ErrorHandler("You can only review groups connected to your assigned students", 403));
  }
  team.status = status;
  team.remarks = status === "rejected" ? remarks : "";
  team.reviewedBy = req.user._id;
  await team.save();
  const students = await User.find({ _id: { $in: team.members }, role: "Student" }).select("_id name email");
  const message = status === "rejected" ? `Group '${team.name}' needs changes: ${remarks}` : `Group '${team.name}' was approved. You can now invite members and submit the shared proposal.`;
  await Promise.all(students.map(async (student) => {
    await Notification.create({ user: student._id, type: status === "rejected" ? "rejection" : "approval", message, link: "/student/groups", priority: "medium" }).catch(() => {});
    sendProjectEmail(student, `Group ${status}`, message, "/student/groups").catch(() => {});
  }));
  res.json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: `Group ${status}` });
});

const resubmitTeamForReview = asyncHandler(async (req, res, next) => {
  const team = await Team.findOne({ _id: req.params.id, createdBy: req.user._id, status: "rejected" });
  if (!team) return next(new ErrorHandler("Rejected group not found or you are not its creator", 404));
  const name = typeof req.body.name === "string" ? req.body.name.trim() : team.name;
  if (!name || name.length > 100) return next(new ErrorHandler("Group name must be 1 to 100 characters", 400));
  team.name = name;
  team.status = "pending";
  team.remarks = "";
  team.reviewedBy = null;
  await team.save();
  res.json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: "Group resubmitted for approval" });
});

module.exports = { listTeams, createTeam, inviteStudent, respondInvite, updateLeader, submitTeamProposal, adminCreateTeam, adminUpdateTeam, reviewTeamProject, reviewTeam, resubmitTeamForReview };
