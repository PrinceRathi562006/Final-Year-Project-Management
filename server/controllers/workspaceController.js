const mongoose = require("mongoose");
const Project = require("../models/project");
const User = require("../models/User");
const Announcement = require("../models/announcement");
const { ErrorHandler } = require("../middlewares/error");
const asyncHandler = require("../middlewares/asyncHandler");

const projectAccess = async (req, projectId, write = false) => {
  if (!mongoose.isValidObjectId(projectId)) throw new ErrorHandler("Invalid project ID", 400);
  const project = await Project.findById(projectId);
  if (!project) throw new ErrorHandler("Project not found", 404);
  const uid = String(req.user._id);
  const students = [project.student, ...(project.teamMembers || [])].map(String);
  const permitted = req.user.role === "Admin" || (req.user.role === "Student" && students.includes(uid)) ||
    (req.user.role === "Teacher" && (String(project.supervisor || "") === uid || await User.exists({ _id: { $in: students }, supervisor: req.user._id })));
  if (!permitted) throw new ErrorHandler("You cannot access this project", 403);
  if (write && req.user.role === "Student" && !students.includes(uid)) throw new ErrorHandler("You cannot change this project", 403);
  return project;
};

const addMilestone = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const title = String(req.body.title || "").trim();
  const dueDate = new Date(req.body.dueDate);
  if (!title || title.length > 120 || Number.isNaN(dueDate.getTime())) throw new ErrorHandler("Provide a milestone title and valid due date", 400);
  project.milestones.push({ title, description: req.body.description || "", dueDate, createdBy: req.user._id });
  project.activity.push({ actor: req.user._id, action: "Milestone added", details: title });
  await project.save();
  res.status(201).json({ success: true, data: { milestones: project.milestones, activity: project.activity } });
});

const updateMilestone = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const milestone = project.milestones.id(req.params.milestoneId);
  if (!milestone) throw new ErrorHandler("Milestone not found", 404);
  if (req.body.title !== undefined) milestone.title = String(req.body.title).trim();
  if (req.body.description !== undefined) milestone.description = req.body.description;
  if (req.body.dueDate !== undefined) {
    const dueDate = new Date(req.body.dueDate);
    if (Number.isNaN(dueDate.getTime())) throw new ErrorHandler("Provide a valid milestone due date", 400);
    milestone.dueDate = dueDate;
  }
  if (req.body.status !== undefined) {
    if (!(["planned", "in_progress", "completed", "blocked"].includes(req.body.status))) throw new ErrorHandler("Invalid milestone status", 400);
    milestone.status = req.body.status === "completed" && req.user.role === "Student" ? "submitted" : req.body.status;
    milestone.completedAt = milestone.status === "completed" ? new Date() : null;
    milestone.approvedBy = milestone.status === "completed" ? req.user._id : null;
    milestone.approvedAt = milestone.status === "completed" ? new Date() : null;
  }
  project.activity.push({ actor: req.user._id, action: milestone.status === "completed" ? "Milestone signed off" : "Milestone updated", details: milestone.title });
  await project.save();
  res.json({ success: true, data: { milestones: project.milestones, activity: project.activity } });
});

const contribute = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  if (req.user.role !== "Student") throw new ErrorHandler("Only project students can log contributions", 403);
  const description = String(req.body.description || "").trim();
  const hours = Number(req.body.hours || 0);
  if (!description || description.length > 1000 || !Number.isFinite(hours) || hours < 0 || hours > 1000) throw new ErrorHandler("Provide a contribution and valid hours", 400);
  project.contributions.push({ student: req.user._id, description, hours, date: req.body.date || new Date() });
  project.activity.push({ actor: req.user._id, action: "Contribution logged", details: description });
  await project.save();
  await project.populate("contributions.student", "name rollNo");
  res.status(201).json({ success: true, data: { contributions: project.contributions } });
});

const setRubric = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  if (req.user.role === "Student") throw new ErrorHandler("Only staff can score project rubrics", 403);
  const criterion = String(req.body.criterion || "").trim();
  const score = Number(req.body.score);
  const maxScore = Number(req.body.maxScore || 100);
  if (!criterion || criterion.length > 120 || !Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore < 1 || score < 0 || score > maxScore) throw new ErrorHandler("Provide a valid criterion and score", 400);
  project.rubricScores.push({ criterion, score, maxScore, comment: req.body.comment || "", assessedBy: req.user._id });
  project.activity.push({ actor: req.user._id, action: "Rubric score added", details: `${criterion}: ${score}/${maxScore}` });
  await project.save();
  await project.populate("rubricScores.assessedBy", "name");
  res.status(201).json({ success: true, data: { rubricScores: project.rubricScores } });
});

const peerReview = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  if (req.user.role !== "Student") throw new ErrorHandler("Only team members can submit peer reviews", 403);
  const members = [...new Set([String(project.student), ...(project.teamMembers || []).map(String)])];
  const reviewee = String(req.body.reviewee || "");
  const score = Number(req.body.score);
  const comment = String(req.body.comment || "").trim();
  if (!members.includes(String(req.user._id)) || !members.includes(reviewee) || reviewee === String(req.user._id)) throw new ErrorHandler("Choose another member of your project team", 400);
  if (!Number.isInteger(score) || score < 1 || score > 5 || comment.length > 1000) throw new ErrorHandler("Provide a score from 1 to 5 and a comment up to 1000 characters", 400);
  const existing = project.peerReviews.find((review) => String(review.reviewer) === String(req.user._id) && String(review.reviewee) === reviewee);
  if (existing) { existing.score = score; existing.comment = comment; }
  else project.peerReviews.push({ reviewer: req.user._id, reviewee, score, comment });
  project.activity.push({ actor: req.user._id, action: "Peer review submitted", details: "Team contribution review" });
  await project.save();
  res.status(201).json({ success: true, message: "Peer review saved" });
});

const projectWorkspace = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId);
  await project.populate(["activity.actor", "contributions.student", "rubricScores.assessedBy", "peerReviews.reviewer", "peerReviews.reviewee"]);
  res.json({ success: true, data: { milestones: project.milestones, activity: project.activity, contributions: project.contributions, rubricScores: project.rubricScores, peerReviews: project.peerReviews } });
});

const archive = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.year) {
    const year = Number(req.query.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new ErrorHandler("Choose a valid project year", 400);
    filter.createdAt = { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) };
  }
  if (req.query.department) filter.student = { $in: await User.find({ role: "Student", department: req.query.department }).distinct("_id") };
  if (req.query.supervisor) filter.supervisor = req.query.supervisor;
  if (req.query.q) {
    const term = String(req.query.q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ title: { $regex: term, $options: "i" } }, { description: { $regex: term, $options: "i" } }];
  }
  if (req.user.role === "Teacher") {
    const assignedStudents = await User.find({ supervisor: req.user._id }).distinct("_id");
    filter.$and = [...(filter.$and || []), { $or: [{ supervisor: req.user._id }, { student: { $in: assignedStudents } }, { teamMembers: { $in: assignedStudents } }] }];
  }
  if (req.user.role === "Student") filter.$and = [...(filter.$and || []), { $or: [{ student: req.user._id }, { teamMembers: req.user._id }] }];
  const [projects, total] = await Promise.all([Project.find(filter).populate("student", "name department rollNo").populate("teamMembers", "name rollNo").populate("supervisor", "name department").sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Project.countDocuments(filter)]);
  res.json({ success: true, data: { projects, page, limit, total, pages: Math.ceil(total / limit) } });
});

const reports = asyncHandler(async (_req, res) => {
  const [byStatus, byDepartment, bySupervisor] = await Promise.all([
    Project.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Project.aggregate([{ $lookup: { from: "users", localField: "student", foreignField: "_id", as: "student" } }, { $unwind: "$student" }, { $group: { _id: "$student.department", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Project.aggregate([{ $group: { _id: "$supervisor", count: { $sum: 1 } } }, { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "supervisor" } }, { $unwind: { path: "$supervisor", preserveNullAndEmptyArrays: true } }, { $project: { _id: 0, supervisor: "$supervisor.name", count: 1 } }, { $sort: { count: -1 } }]),
  ]);
  res.json({ success: true, data: { byStatus, byDepartment, bySupervisor } });
});

const calendar = asyncHandler(async (req, res) => {
  const Deadline = require("../models/deadline");
  const MeetingRequest = require("../models/meetingRequest");
  const user = req.user;
  const assignedStudents = user.role === "Teacher" ? await User.find({ supervisor: user._id }).distinct("_id") : [];
  const projectQuery = user.role === "Admin" ? {} : user.role === "Teacher"
    ? { $or: [{ supervisor: user._id }, { student: { $in: assignedStudents } }, { teamMembers: { $in: assignedStudents } }] }
    : { $or: [{ student: user._id }, { teamMembers: user._id }] };
  const projects = await Project.find(projectQuery).select("_id title deadline").lean();
  const projectIds = projects.map((project) => project._id);
  const deadlineQuery = user.role === "Admin" ? {} : { $or: [{ project: null }, { project: { $in: projectIds } }] };
  const deadlines = await Deadline.find(deadlineQuery).select("name dueDate project").lean();
  const meetingQuery = user.role === "Admin" ? {} : user.role === "Teacher" ? { supervisor: user._id } : { student: user._id };
  const meetings = await MeetingRequest.find(meetingQuery).select("requestedAt startAt endAt status").lean();
  const escape = (value) => String(value || "").replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\r?\n/g, "\\n");
  const events = [...projects.filter((p) => p.deadline).map((p) => ({ title: `${p.title} deadline`, date: p.deadline })), ...deadlines.map((d) => ({ title: d.name, date: d.dueDate })), ...meetings.map((meeting) => ({ title: `Project meeting (${meeting.status})`, date: meeting.startAt || meeting.requestedAt, endAt: meeting.endAt }))];
  const stamp = (date) => new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ProjectHub//Calendar//EN", ...events.flatMap((event, i) => ["BEGIN:VEVENT", `UID:${i}-${Date.now()}@projecthub`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(event.date)}`, ...(event.endAt ? [`DTEND:${stamp(event.endAt)}`] : []), `SUMMARY:${escape(event.title)}`, "END:VEVENT"]), "END:VCALENDAR"];
  res.type("text/calendar").set("Content-Disposition", "attachment; filename=projecthub-calendar.ics").send(lines.join("\r\n"));
});

const calendarEvents = asyncHandler(async (req, res) => {
  const Deadline = require("../models/deadline");
  const user = req.user;
  const assignedStudents = user.role === "Teacher" ? await User.find({ supervisor: user._id }).distinct("_id") : [];
  const projectQuery = user.role === "Admin" ? {} : user.role === "Teacher"
    ? { $or: [{ supervisor: user._id }, { student: { $in: assignedStudents } }, { teamMembers: { $in: assignedStudents } }] }
    : { $or: [{ student: user._id }, { teamMembers: user._id }] };
  const projects = await Project.find(projectQuery).select("_id title deadline").lean();
  const projectIds = projects.map((project) => project._id);
  const deadlineQuery = user.role === "Admin" ? {} : { $or: [{ project: null }, { project: { $in: projectIds } }] };
  const deadlines = await Deadline.find(deadlineQuery).select("name dueDate project").populate("project", "title").sort({ dueDate: 1 }).lean();
  const events = [...projects.filter((project) => project.deadline).map((project) => ({ title: `${project.title} deadline`, date: project.deadline, kind: "Project deadline" })), ...deadlines.map((deadline) => ({ title: deadline.name, date: deadline.dueDate, kind: deadline.project?.title || "General deadline" }))].sort((a, b) => new Date(a.date) - new Date(b.date));
  const MeetingRequest = require("../models/meetingRequest");
  const meetingQuery = user.role === "Admin" ? {} : user.role === "Teacher" ? { supervisor: user._id } : { student: user._id };
  const meetings = await MeetingRequest.find(meetingQuery).select("requestedAt startAt endAt status").lean();
  events.push(...meetings.map((meeting) => ({ title: `Project meeting (${meeting.status})`, date: meeting.startAt || meeting.requestedAt, endAt: meeting.endAt, kind: "Project meeting" })));
  events.sort((a, b) => new Date(a.date) - new Date(b.date));
  res.json({ success: true, data: { events } });
});

const listAnnouncements = asyncHandler(async (req, res) => {
  const announcements = await Announcement.find({ published: true, audience: req.user.role }).populate("createdBy", "name role").sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, data: { announcements } });
});
const getPreferences = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("notificationPreferences").lean();
  res.json({ success: true, data: { notificationPreferences: user?.notificationPreferences || { projectEmails: true } } });
});
const updatePreferences = asyncHandler(async (req, res) => {
  if (typeof req.body.projectEmails !== "boolean") throw new ErrorHandler("Choose whether project emails are enabled", 400);
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { "notificationPreferences.projectEmails": req.body.projectEmails } }, { new: true }).select("notificationPreferences").lean();
  res.json({ success: true, data: { notificationPreferences: user.notificationPreferences }, message: "Notification preferences saved" });
});
const createAnnouncement = asyncHandler(async (req, res) => {
  const title = String(req.body.title || "").trim();
  const message = String(req.body.message || "").trim();
  const audience = Array.isArray(req.body.audience) ? req.body.audience : ["Student", "Teacher"];
  if (!title || title.length > 160 || !message || message.length > 3000 || !audience.length || audience.some((role) => !["Student", "Teacher", "Admin"].includes(role))) throw new ErrorHandler("Provide a title, message and valid audience", 400);
  const announcement = await Announcement.create({ title, message, audience, createdBy: req.user._id });
  const recipients = await User.find({ role: { $in: audience } }).select("_id").lean();
  const Notification = require("../models/notification");
  if (recipients.length) await Notification.insertMany(recipients.map(({ _id }) => ({ user: _id, type: "system", message: title, link: "/", priority: "medium" })), { ordered: false });
  res.status(201).json({ success: true, data: { announcement } });
});

module.exports = { addMilestone, updateMilestone, contribute, setRubric, peerReview, projectWorkspace, archive, reports, calendar, calendarEvents, listAnnouncements, getPreferences, updatePreferences, createAnnouncement };
