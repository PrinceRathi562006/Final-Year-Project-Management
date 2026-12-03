const mongoose = require("mongoose");
const asyncHandler = require("../middlewares/asyncHandler");
const { ErrorHandler } = require("../middlewares/error");
const Team = require("../models/team");
const GroupCategory = require("../models/groupCategory");
const GroupSubcategory = require("../models/groupSubcategory");
const User = require("../models/User");
const Project = require("../models/project");
const Notification = require("../models/notification");
const { sendProjectEmail } = require("../services/projectEmailService");

const runTransaction = async (work) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  }
  finally { await session.endSession(); }
};

const teamDetails = (query) => query
  .populate("category", "name")
  .populate("subcategory", "name category")
  .populate({ path: "members", select: "name email rollNo department supervisor", populate: { path: "supervisor", select: "name email department" } })
  .populate("leader", "name email rollNo")
  .populate("createdBy", "name email rollNo")
  .populate("invites.student", "name email rollNo")
  .populate("reviewedBy", "name email")
  .populate({ path: "project", populate: [{ path: "supervisor", select: "name email" }, { path: "student", select: "name email rollNo" }, { path: "teamMembers", select: "name email rollNo" }] });

const canManageTeam = async (team, user) => {
  if (user.role === "Admin" || String(team.createdBy) === String(user._id)) return true;
  if (user.role === "Student") return team.members.some((member) => String(member) === String(user._id));
  if (user.role !== "Teacher") return false;
  return Boolean(await User.exists({ _id: { $in: team.members }, supervisor: user._id }) ||
    (team.project && await Project.exists({ _id: team.project, supervisor: user._id })));
};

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
  const { category, subcategory } = await resolveGroupClassification(req.body.category, req.body.subcategory);
  if (req.user.team) return next(new ErrorHandler("Leave your current team before creating another", 409));
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
  if (Boolean(title) !== Boolean(description) || title.length > 200 || description.length > 2000) return next(new ErrorHandler("Enter both a project title and description, within the character limits", 400));
  const supervisorId = req.body.supervisorId || null;
  if (title && supervisorId && !(await User.exists({ _id: supervisorId, role: "Teacher" }))) return next(new ErrorHandler("Select a valid supervisor", 400));
  const inviteRollNos = Array.isArray(req.body.inviteRollNos)
    ? [...new Set(req.body.inviteRollNos.map((value) => String(value).trim().toUpperCase()).filter(Boolean))]
    : typeof req.body.inviteRollNos === "string"
      ? [...new Set(req.body.inviteRollNos.split(/[\s,;]+/).map((value) => value.trim().toUpperCase()).filter(Boolean))]
      : [];
  if (inviteRollNos.length > 20) return next(new ErrorHandler("You can invite up to 20 students at a time", 400));
  const invitees = inviteRollNos.length ? await User.find({ role: "Student", rollNo: { $in: inviteRollNos } }).select("_id rollNo team") : [];
  if (invitees.length !== inviteRollNos.length) return next(new ErrorHandler("One or more roll numbers do not match a student account", 400));
  if (invitees.some((student) => student.team || String(student._id) === String(req.user._id))) return next(new ErrorHandler("Invitees must be other students who are not already in a group", 409));
  const team = await runTransaction(async (session) => {
    const [createdTeam] = await Team.create([{ name, category, subcategory, createdBy: req.user._id, leader: req.user._id, members: [req.user._id], invites: invitees.map((student) => ({ student: student._id })), status: "pending" }], { session });
    const claimed = await User.findOneAndUpdate({ _id: req.user._id, role: "Student", team: null }, { $set: { team: createdTeam._id } }, { new: true, session });
    if (!claimed) throw new ErrorHandler("Leave your current team before creating another", 409);
    if (title) {
      const [project] = await Project.create([{ student: req.user._id, team: createdTeam._id, teamMembers: [req.user._id], supervisor: supervisorId, title, description, status: "pending" }], { session });
      createdTeam.project = project._id;
      await createdTeam.save({ session });
    }
    return createdTeam;
  });
  if (invitees.length) {
    await Notification.insertMany(invitees.map((student) => ({ user: student._id, type: "request", message: `You have been invited to join ${name}.`, link: "/student/groups", priority: "medium" })), { ordered: false }).catch((error) => console.error("Initial group invitation notifications could not be created:", error.message));
  }
  res.status(201).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) } });
});

const inviteStudent = asyncHandler(async (req, res, next) => {
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if ((team.status || "approved") === "rejected" && req.user.role === "Student") return next(new ErrorHandler("Resubmit this group before inviting members", 409));
  if (!(await canManageTeam(team, req.user))) return next(new ErrorHandler("You can only invite members to a group you created or supervise", 403));
  const rollNo = typeof req.body.rollNo === "string" ? req.body.rollNo.trim().toUpperCase() : "";
  const student = await User.findOne({ rollNo, role: "Student" });
  if (!student) return next(new ErrorHandler("No student found with that roll number", 404));
  if (req.user.role === "Teacher" && String(student.supervisor || "") !== String(req.user._id)) return next(new ErrorHandler("Teachers can invite only students assigned to them", 403));
  if (team.members.some((id) => String(id) === String(student._id)) || team.invites.some((item) => String(item.student) === String(student._id) && item.status === "pending")) return next(new ErrorHandler("Student is already in this group or has a pending invitation", 409));
  if (student.team) return next(new ErrorHandler("Student already belongs to a group", 409));
  team.invites.push({ student: student._id });
  await team.save();
  await Notification.create({ user: student._id, type: "request", message: "You have been invited to join " + team.name + ".", link: "/student/groups", priority: "medium" });
  res.status(200).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: "Invitation sent" });
});

const respondInvite = asyncHandler(async (req, res, next) => {
  const action = req.body.action;
  if (!["accept", "decline"].includes(action)) return next(new ErrorHandler("Choose accept or decline", 400));
  if (action === "accept" && req.user.team) return next(new ErrorHandler("Leave your current group before accepting another invitation", 409));
  const team = await Team.findOne({ _id: req.params.id, "invites.student": req.user._id, "invites.status": "pending" });
  if (!team) return next(new ErrorHandler("Pending invitation not found", 404));
  if ((team.status || "approved") === "rejected") return next(new ErrorHandler("This group was rejected. Wait for it to be resubmitted before joining", 409));
  await runTransaction(async (session) => {
    const currentTeam = await Team.findOne({ _id: team._id, "invites.student": req.user._id, "invites.status": "pending" }).session(session);
    if (!currentTeam) throw new ErrorHandler("Pending invitation not found", 404);
    const invite = currentTeam.invites.find((item) => String(item.student) === String(req.user._id) && item.status === "pending");
    invite.status = action === "accept" ? "accepted" : "declined";
    if (action === "accept") {
      currentTeam.members.addToSet(req.user._id);
      const claimed = await User.findOneAndUpdate({ _id: req.user._id, role: "Student", team: null }, { $set: { team: currentTeam._id } }, { new: true, session });
      if (!claimed) throw new ErrorHandler("Leave your current group before accepting another invitation", 409);
      if (currentTeam.project) await Project.updateOne({ _id: currentTeam.project }, { $addToSet: { teamMembers: req.user._id } }, { session });
    }
    await currentTeam.save({ session });
  });
  res.json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: action === "accept" ? "You joined the group" : "Invitation declined" });
});

const updateLeader = asyncHandler(async (req, res, next) => {
  const team = await Team.findById(req.params.id);
  if (!team) return next(new ErrorHandler("Group not found", 404));
  if (!(await canManageTeam(team, req.user))) return next(new ErrorHandler("You can only update a group you created or supervise", 403));
  if (!team.members.some((id) => String(id) === String(req.body.leaderId))) return next(new ErrorHandler("Leader must be an active group member", 400));
  team.leader = req.body.leaderId;
  await runTransaction(async (session) => {
    if (team.project) await Project.updateOne({ _id: team.project }, { $set: { student: req.body.leaderId, teamMembers: team.members } }, { session });
    await team.save({ session });
  });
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
  const members = await User.find({ _id: { $in: team.members } }).select("supervisor").lean();
  const supervisors = [...new Set(members.map((member) => String(member.supervisor || "")).filter(Boolean))];
  await runTransaction(async (session) => {
    const currentTeam = await Team.findById(team._id).session(session);
    if (!currentTeam) throw new ErrorHandler("Group not found", 404);
    let project = currentTeam.project ? await Project.findById(currentTeam.project).session(session) : null;
    if (project && project.status !== "rejected") throw new ErrorHandler("This group already has an active project", 409);
    if (!project) project = new Project({ student: currentTeam.leader, team: currentTeam._id, teamMembers: currentTeam.members });
    project.student = currentTeam.leader;
    project.team = currentTeam._id;
    project.teamMembers = currentTeam.members;
    project.title = title;
    project.description = description;
    project.status = "pending";
    project.remarks = "";
    project.supervisor = supervisors.length === 1 ? supervisors[0] : null;
    project.activity.push({ actor: req.user._id, action: "Group proposal submitted", details: title });
    await project.save({ session });
    currentTeam.project = project._id;
    await currentTeam.save({ session });
  });
  res.status(201).json({ success: true, data: { team: await teamDetails(Team.findById(team._id)) }, message: "Group proposal submitted for review" });
});

const adminCreateTeam = asyncHandler(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  const { category, subcategory } = await resolveGroupClassification(req.body.category, req.body.subcategory);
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
  const team = await runTransaction(async (session) => {
    const [createdTeam] = await Team.create([{ name, category, subcategory, createdBy: req.user._id, members: ids, leader: leaderId }], { session });
    const claimed = await User.updateMany({ _id: { $in: ids }, role: "Student", team: null }, { $set: { team: createdTeam._id } }, { session });
    if (claimed.modifiedCount !== ids.length) throw new ErrorHandler("Every selected student must exist and be available", 409);
    if (title) {
      const [project] = await Project.create([{ student: leaderId, team: createdTeam._id, teamMembers: ids, supervisor: supervisorId, title, description, status: "pending", ...(req.body.deadline ? { deadline: new Date(req.body.deadline) } : {}) }], { session });
      createdTeam.project = project._id;
      await createdTeam.save({ session });
    }
    return createdTeam;
  });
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
  if (req.body.category !== undefined) {
    const classification = await resolveGroupClassification(req.body.category, req.body.subcategory);
    team.category = classification.category;
    team.subcategory = classification.subcategory;
  } else if (req.body.subcategory !== undefined) {
    const classification = await resolveGroupClassification(team.category ? String(team.category) : "", req.body.subcategory);
    team.category = classification.category;
    team.subcategory = classification.subcategory;
  }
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
    updatedProject = project;
    team.project = project._id;
  }
  await runTransaction(async (session) => {
    if (updatedProject) await updatedProject.save({ session });
    await team.save({ session });
  });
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
  project.activity.push({ actor: req.user._id, action: "Group project reviewed", details: `Status set to ${status}${remarks ? `: ${remarks}` : ""}` });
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

const resolveGroupCategory = async (categoryId) => {
  if (categoryId === null || categoryId === "") return null;
  if (typeof categoryId !== "string" || !mongoose.isValidObjectId(categoryId)) {
    throw new ErrorHandler("Select a valid group category", 400);
  }
  const category = await GroupCategory.findById(categoryId).select("_id");
  if (!category) throw new ErrorHandler("Group category not found", 404);
  return category._id;
};

const resolveGroupClassification = async (categoryId, subcategoryId) => {
  const category = await resolveGroupCategory(categoryId);
  if (!category) {
    if (subcategoryId) throw new ErrorHandler("Choose a category before selecting a subcategory", 400);
    return { category: null, subcategory: null };
  }
  const subcategories = await GroupSubcategory.find({ category }).select("_id").lean();
  if (!subcategories.length) {
    if (subcategoryId) throw new ErrorHandler("This category has no subcategories", 400);
    return { category, subcategory: null };
  }
  if (!subcategoryId || !mongoose.isValidObjectId(subcategoryId)) {
    throw new ErrorHandler("Choose a subcategory for this category", 400);
  }
  const selected = subcategories.find((item) => String(item._id) === String(subcategoryId));
  if (!selected) throw new ErrorHandler("Selected subcategory does not belong to this category", 400);
  return { category, subcategory: selected._id };
};

const migrateLegacyTeamCategories = async ({ teamsCollection = mongoose.connection.collection("teams"), categoryModel = GroupCategory } = {}) => {
  const collection = teamsCollection;
  const legacyTeams = await collection.find({ category: { $type: "string" } }, { projection: { _id: 1, category: 1 } }).toArray();
  for (const team of legacyTeams) {
    const label = typeof team.category === "string" ? team.category.trim() : "";
    const normalizedName = label.toLocaleLowerCase("en");
    if (!normalizedName) {
      await collection.updateOne({ _id: team._id }, { $unset: { category: 1 } });
      continue;
    }
    let category = await categoryModel.findOne({ normalizedName });
    if (!category && categoryModel.find) {
      const existing = await categoryModel.find().select("_id name").lean();
      category = existing.find((entry) => entry.name.trim().toLocaleLowerCase("en") === normalizedName) || null;
    }
    if (!category) {
      try {
        category = await categoryModel.create({ name: label, normalizedName });
      } catch (error) {
        if (error.code !== 11000) throw error;
        category = await categoryModel.findOne({ normalizedName });
      }
    }
    if (category) await collection.updateOne({ _id: team._id }, { $set: { category: category._id } });
  }
};

const listGroupCategories = asyncHandler(async (_req, res) => {
  const categories = await GroupCategory.aggregate([
    { $lookup: { from: "groupsubcategories", localField: "_id", foreignField: "category", as: "subcategories" } },
    { $lookup: { from: "teams", localField: "_id", foreignField: "category", as: "groups" } },
    { $addFields: { groupCount: { $size: "$groups" } } },
    { $project: { groups: 0 } },
    { $sort: { name: 1 } },
  ]);
  res.json({ success: true, data: { categories } });
});

const createGroupSubcategory = asyncHandler(async (req, res, next) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 120) return next(new ErrorHandler("Subcategory name must be 1 to 120 characters", 400));
  if (!mongoose.isValidObjectId(req.params.categoryId)) return next(new ErrorHandler("Invalid category ID", 400));
  if (!(await GroupCategory.exists({ _id: req.params.categoryId }))) return next(new ErrorHandler("Category not found", 404));
  try {
    const subcategory = await GroupSubcategory.create({ name, category: req.params.categoryId, createdBy: req.user._id });
    return res.status(201).json({ success: true, data: { subcategory }, message: "Subcategory created" });
  } catch (error) {
    if (error.code === 11000) return next(new ErrorHandler("A subcategory with this name already exists in this category", 409));
    throw error;
  }
});

const createGroupCategory = asyncHandler(async (req, res, next) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 120) return next(new ErrorHandler("Category name must be 1 to 120 characters", 400));
  try {
    const category = await GroupCategory.create({ name, createdBy: req.user._id });
    return res.status(201).json({ success: true, data: { category }, message: "Category created" });
  } catch (error) {
    if (error.code === 11000) return next(new ErrorHandler("A category with this name already exists", 409));
    throw error;
  }
});

const updateGroupCategory = asyncHandler(async (req, res, next) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 120) return next(new ErrorHandler("Category name must be 1 to 120 characters", 400));
  try {
    const category = await GroupCategory.findById(req.params.categoryId);
    if (!category) return next(new ErrorHandler("Category not found", 404));
    await renameGroupCategory(category, name);
    return res.json({ success: true, data: { category }, message: "Category updated" });
  } catch (error) {
    if (error.code === 11000) return next(new ErrorHandler("A category with this name already exists", 409));
    throw error;
  }
});

const renameGroupCategory = async (category, name) => {
  category.name = name;
  await category.save();
  return category;
};

const deleteGroupCategory = asyncHandler(async (req, res, next) => {
  const category = await GroupCategory.findById(req.params.categoryId);
  if (!category) return next(new ErrorHandler("Category not found", 404));
  const groupCount = await Team.countDocuments({ category: category._id });
  if (groupCount > 0) return next(new ErrorHandler(`This category is assigned to ${groupCount} group${groupCount === 1 ? "" : "s"}. Reassign those groups before deleting it.`, 409));
  await GroupSubcategory.deleteMany({ category: category._id });
  await category.deleteOne();
  res.json({ success: true, message: "Category deleted" });
});

module.exports = { listTeams, createTeam, inviteStudent, respondInvite, updateGroupCategory, renameGroupCategory, updateLeader, submitTeamProposal, adminCreateTeam, adminUpdateTeam, reviewTeamProject, reviewTeam, resubmitTeamForReview, listGroupCategories, createGroupCategory, deleteGroupCategory, createGroupSubcategory, migrateLegacyTeamCategories, resolveGroupCategory, resolveGroupClassification };
