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

const taskAccess = (project, taskId) => {
  const task = project.tasks.id(taskId);
  if (!task) throw new ErrorHandler("Task not found", 404);
  return task;
};

const safeProjectPopulates = [
  { path: "activity.actor", select: "name role" },
  { path: "contributions.student", select: "name rollNo" },
  { path: "rubricScores.assessedBy", select: "name role" },
  { path: "peerReviews.reviewer", select: "name rollNo" },
  { path: "peerReviews.reviewee", select: "name rollNo" },
  { path: "tasks.assignee", select: "name role" },
  { path: "tasks.createdBy", select: "name role" },
  { path: "tasks.comments.author", select: "name role" },
  { path: "tasks.subtasks.createdBy", select: "name role" },
  { path: "tasks.timeEntries.user", select: "name role" },
  { path: "chatMessages.author", select: "name role" },
];

const createTask = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const title = String(req.body.title || "").trim();
  const description = String(req.body.description || "").trim();
  const priority = req.body.priority || "medium";
  const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
  const recurring = req.body.recurring || "none";
  const members = [...new Set([String(project.student), ...(project.teamMembers || []).map(String)])];
  const assignee = req.body.assignee ? String(req.body.assignee) : null;
  const subtaskTitles = Array.isArray(req.body.subtasks) ? req.body.subtasks.map((title) => String(title).trim()).filter(Boolean) : [];
  if (!title || title.length > 160 || description.length > 2000) throw new ErrorHandler("Provide a task title and a description up to 2000 characters", 400);
  if (!["low", "medium", "high", "urgent"].includes(priority) || !["none", "weekly", "monthly"].includes(recurring)) throw new ErrorHandler("Choose a valid priority and recurrence", 400);
  if (dueDate && Number.isNaN(dueDate.getTime())) throw new ErrorHandler("Choose a valid due date", 400);
  if (assignee && (!mongoose.isValidObjectId(assignee) || !members.includes(assignee))) throw new ErrorHandler("Assign this task to a project member", 400);
  if (subtaskTitles.length > 20 || subtaskTitles.some((subtask) => subtask.length > 160)) throw new ErrorHandler("A task can have up to 20 subtasks of 160 characters", 400);
  const task = project.tasks.create({ title, description, priority, dueDate, recurring, assignee, createdBy: req.user._id, subtasks: subtaskTitles.map((title) => ({ title, createdBy: req.user._id })) });
  project.tasks.push(task);
  project.activity.push({ actor: req.user._id, action: "Task created", details: title });
  await project.save();
  await project.populate([{ path: "tasks.assignee", select: "name role" }, { path: "tasks.createdBy", select: "name role" }, { path: "tasks.subtasks.createdBy", select: "name role" }]);
  if (assignee && assignee !== String(req.user._id)) {
    const Notification = require("../models/notification");
    Notification.create({ user: assignee, type: "system", priority: priority === "urgent" ? "high" : "medium", message: `You were assigned: ${title}`, link: "/student/workspace" }).catch((error) => console.error("Task assignment notification failed:", error.message));
  }
  res.status(201).json({ success: true, data: { task: project.tasks.id(task._id) } });
});

const updateTask = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const task = taskAccess(project, req.params.taskId);
  const wasDone = task.status === "done";
  const members = [...new Set([String(project.student), ...(project.teamMembers || []).map(String)])];
  if (req.body.title !== undefined) {
    const title = String(req.body.title).trim();
    if (!title || title.length > 160) throw new ErrorHandler("Task title must be 1 to 160 characters", 400);
    task.title = title;
  }
  if (req.body.description !== undefined) {
    const description = String(req.body.description).trim();
    if (description.length > 2000) throw new ErrorHandler("Task description cannot exceed 2000 characters", 400);
    task.description = description;
  }
  if (req.body.status !== undefined) {
    if (!["todo", "in_progress", "review", "done"].includes(req.body.status)) throw new ErrorHandler("Choose a valid task status", 400);
    if (req.body.status === "done") {
      const dependencies = task.dependsOn.map(String);
      const incomplete = project.tasks.filter((item) => dependencies.includes(String(item._id)) && item.status !== "done");
      if (incomplete.length) throw new ErrorHandler("Complete this task's dependencies first", 409);
    }
    task.status = req.body.status;
  }
  if (req.body.priority !== undefined) {
    if (!["low", "medium", "high", "urgent"].includes(req.body.priority)) throw new ErrorHandler("Choose a valid priority", 400);
    task.priority = req.body.priority;
  }
  if (req.body.dueDate !== undefined) {
    const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
    if (dueDate && Number.isNaN(dueDate.getTime())) throw new ErrorHandler("Choose a valid due date", 400);
    task.dueDate = dueDate;
  }
  if (req.body.assignee !== undefined) {
    const assignee = req.body.assignee ? String(req.body.assignee) : null;
    if (assignee && (!mongoose.isValidObjectId(assignee) || !members.includes(assignee))) throw new ErrorHandler("Assign this task to a project member", 400);
    task.assignee = assignee;
  }
  if (req.body.recurring !== undefined) {
    if (!["none", "weekly", "monthly"].includes(req.body.recurring)) throw new ErrorHandler("Choose a valid recurrence", 400);
    task.recurring = req.body.recurring;
  }
  if (req.body.dependsOn !== undefined) {
    if (!Array.isArray(req.body.dependsOn) || req.body.dependsOn.some((id) => !mongoose.isValidObjectId(id) || String(id) === String(task._id) || !project.tasks.id(id))) throw new ErrorHandler("Dependencies must be other tasks in this project", 400);
    const requestedDependencies = [...new Set(req.body.dependsOn.map(String))];
    const reachesTask = (taskId, visited = new Set()) => {
      if (taskId === String(task._id)) return true;
      if (visited.has(taskId)) return false;
      visited.add(taskId);
      return (project.tasks.id(taskId)?.dependsOn || []).some((dependencyId) => reachesTask(String(dependencyId), visited));
    };
    if (requestedDependencies.some((dependencyId) => reachesTask(dependencyId))) throw new ErrorHandler("Task dependencies cannot contain a cycle", 400);
    task.dependsOn = requestedDependencies;
  }
  if (req.body.attachments !== undefined) {
    if (!Array.isArray(req.body.attachments) || req.body.attachments.length > 5 || req.body.attachments.some((id) => !mongoose.isValidObjectId(id) || !project.files.id(id))) throw new ErrorHandler("Choose up to 5 files attached to this project", 400);
    task.attachments = [...new Set(req.body.attachments.map(String))];
  }
  if (task.status === "done" && project.tasks.some((item) => task.dependsOn.map(String).includes(String(item._id)) && item.status !== "done")) throw new ErrorHandler("Complete this task's dependencies first", 409);
  project.activity.push({ actor: req.user._id, action: "Task updated", details: task.title });
  if (task.status === "done" && !wasDone && task.recurring !== "none") {
    const nextDate = new Date(task.dueDate || Date.now());
    if (task.recurring === "weekly") nextDate.setDate(nextDate.getDate() + 7);
    else {
      const originalDay = nextDate.getDate();
      nextDate.setDate(1);
      nextDate.setMonth(nextDate.getMonth() + 1);
      const finalDay = new Date(nextDate.getFullYear(), nextDate.getMonth() + 1, 0).getDate();
      nextDate.setDate(Math.min(originalDay, finalDay));
    }
    project.tasks.push({ title: task.title, description: task.description, priority: task.priority, dueDate: nextDate, assignee: task.assignee, recurring: task.recurring, createdBy: task.createdBy, subtasks: task.subtasks.map((subtask) => ({ title: subtask.title, createdBy: req.user._id })) });
    project.activity.push({ actor: req.user._id, action: "Recurring task scheduled", details: `${task.title} · ${nextDate.toLocaleDateString()}` });
  }
  await project.save();
  await project.populate([{ path: "tasks.assignee", select: "name role" }, { path: "tasks.createdBy", select: "name role" }, { path: "tasks.comments.author", select: "name role" }, { path: "tasks.subtasks.createdBy", select: "name role" }]);
  res.json({ success: true, data: { task: project.tasks.id(task._id) } });
});

const addTaskComment = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const task = taskAccess(project, req.params.taskId);
  const body = String(req.body.body || "").trim();
  if (!body || body.length > 1000) throw new ErrorHandler("Comment must be 1 to 1000 characters", 400);
  task.comments.push({ author: req.user._id, body });
  project.activity.push({ actor: req.user._id, action: "Task comment added", details: `${task.title}: ${body.slice(0, 120)}` });
  await project.save();
  await project.populate("tasks.comments.author", "name role");
  const mentionNames = [...new Set([...body.matchAll(/@([\w.-]+)/g)].map((match) => match[1].toLowerCase()))];
  if (mentionNames.length) {
    const memberIds = [...new Set([String(project.student), ...(project.teamMembers || []).map(String)])];
    const members = await User.find({ _id: { $in: memberIds } }).select("name email").lean();
    const mentioned = members.filter((member) => mentionNames.includes(member.name.split(/\s+/)[0].toLowerCase()) || mentionNames.includes(member.email.split("@")[0].toLowerCase())).filter((member) => String(member._id) !== String(req.user._id));
    if (mentioned.length) {
      const Notification = require("../models/notification");
      await Notification.insertMany(mentioned.map((member) => ({ user: member._id, type: "system", priority: "medium", message: `${req.user.name} mentioned you on “${task.title}”`, link: "/student/workspace" })));
    }
  }
  res.status(201).json({ success: true, data: { comments: project.tasks.id(task._id).comments } });
});

const addTaskSubtask = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const task = taskAccess(project, req.params.taskId);
  const title = String(req.body.title || "").trim();
  if (!title || title.length > 160 || task.subtasks.length >= 20) throw new ErrorHandler("Provide a subtask title; each task supports up to 20 subtasks", 400);
  task.subtasks.push({ title, createdBy: req.user._id });
  project.activity.push({ actor: req.user._id, action: "Subtask added", details: `${task.title}: ${title}` });
  await project.save();
  res.status(201).json({ success: true, data: { subtasks: task.subtasks } });
});

const updateTaskSubtask = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const task = taskAccess(project, req.params.taskId);
  const subtask = task.subtasks.id(req.params.subtaskId);
  if (!subtask) throw new ErrorHandler("Subtask not found", 404);
  if (req.body.completed !== undefined) {
    if (typeof req.body.completed !== "boolean") throw new ErrorHandler("Subtask completion must be true or false", 400);
    subtask.completed = req.body.completed;
  }
  if (req.body.title !== undefined) {
    const title = String(req.body.title).trim();
    if (!title || title.length > 160) throw new ErrorHandler("Subtask title must be 1 to 160 characters", 400);
    subtask.title = title;
  }
  await project.save();
  res.json({ success: true, data: { subtask } });
});

const addTaskTime = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const task = taskAccess(project, req.params.taskId);
  const hours = Number(req.body.hours);
  const note = String(req.body.note || "").trim();
  if (!Number.isFinite(hours) || hours < 0.1 || hours > 24 || note.length > 500) throw new ErrorHandler("Enter 0.1 to 24 hours and a note up to 500 characters", 400);
  task.timeEntries.push({ user: req.user._id, hours, note });
  project.activity.push({ actor: req.user._id, action: "Task time logged", details: `${task.title}: ${hours}h` });
  await project.save();
  res.status(201).json({ success: true, data: { timeEntries: task.timeEntries } });
});

const deleteTask = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const task = taskAccess(project, req.params.taskId);
  const taskTitle = task.title;
  if (project.tasks.some((item) => item.dependsOn.some((id) => String(id) === String(task._id)))) throw new ErrorHandler("Remove this task from other task dependencies first", 409);
  task.deleteOne();
  project.activity.push({ actor: req.user._id, action: "Task deleted", details: taskTitle });
  await project.save();
  res.json({ success: true, message: "Task deleted" });
});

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
  if (milestone.approvedAt && req.user.role === "Student") throw new ErrorHandler("A signed-off milestone cannot be edited", 403);
  const previousStatus = milestone.status;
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
  if (req.body.status !== undefined && req.body.status !== previousStatus && milestone.status === "completed") {
    milestone.approvedBy = req.user._id;
    milestone.approvedAt = new Date();
    project.activity.push({ actor: req.user._id, action: "Milestone signed off", details: milestone.title });
  } else {
    project.activity.push({ actor: req.user._id, action: "Milestone updated", details: milestone.title });
  }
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

const setContributionApproval = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  if (req.user.role === "Student") throw new ErrorHandler("Only staff can approve contributions", 403);
  const contribution = project.contributions.id(req.params.contributionId);
  if (!contribution) throw new ErrorHandler("Contribution not found", 404);
  const approved = req.body.approved === undefined ? true : req.body.approved;
  if (typeof approved !== "boolean") throw new ErrorHandler("Approval must be true or false", 400);
  contribution.approved = approved;
  contribution.approvedBy = approved ? req.user._id : null;
  project.activity.push({ actor: req.user._id, action: approved ? "Contribution approved" : "Contribution approval removed", details: contribution.description });
  await project.save();
  await project.populate("contributions.approvedBy", "name");
  res.json({ success: true, data: { contribution } });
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
  await project.populate(safeProjectPopulates);
  const peerReviews = req.user.role === "Student"
    ? project.peerReviews.filter((review) => String(review.reviewer?._id || review.reviewer) === String(req.user._id))
    : project.peerReviews;
  const activity = req.user.role === "Student"
    ? project.activity.map((entry) => entry.action === "Peer review submitted" ? { ...entry.toObject(), actor: null } : entry)
    : project.activity;
  res.json({ success: true, data: { milestones: project.milestones, activity, contributions: project.contributions, rubricScores: project.rubricScores, peerReviews, tasks: project.tasks, chatMessages: project.chatMessages.slice(-100), files: project.files.map((file) => ({ _id: file._id, originalName: file.originalName, category: file.category, uploadedAt: file.uploadedAt })), githubRepoUrl: project.githubRepoUrl || "" } });
});

const sendChatMessage = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  const body = String(req.body.body || "").trim();
  const attachmentIds = Array.isArray(req.body.attachments) ? [...new Set(req.body.attachments.map(String))] : [];
  if (!body || body.length > 1500) throw new ErrorHandler("Message must be 1 to 1500 characters", 400);
  if (attachmentIds.length > 5 || attachmentIds.some((id) => !mongoose.isValidObjectId(id) || !project.files.id(id))) throw new ErrorHandler("Choose up to 5 files attached to this project", 400);
  project.chatMessages.push({ author: req.user._id, body, attachments: attachmentIds });
  if (project.chatMessages.length > 500) project.chatMessages.splice(0, project.chatMessages.length - 500);
  project.activity.push({ actor: req.user._id, action: "Team message", details: body.slice(0, 120) });
  await project.save();
  const message = project.chatMessages[project.chatMessages.length - 1];
  await project.populate({ path: "chatMessages.author", select: "name role" });
  const populatedMessage = project.chatMessages.id(message._id);
  const names = [...new Set([...body.matchAll(/@([\w.-]+)/g)].map((match) => match[1].toLowerCase()))];
  if (names.length) {
    const memberIds = [...new Set([String(project.student), ...(project.teamMembers || []).map(String)])];
    const members = await User.find({ _id: { $in: memberIds } }).select("name email").lean();
    const mentioned = members.filter((member) => names.includes(member.name.split(/\s+/)[0].toLowerCase()) || names.includes(member.email.split("@")[0].toLowerCase())).filter((member) => String(member._id) !== String(req.user._id));
    if (mentioned.length) {
      const Notification = require("../models/notification");
      await Notification.insertMany(mentioned.map((member) => ({ user: member._id, type: "system", priority: "medium", message: `${req.user.name} mentioned you in the project chat`, link: "/student/workspace" }))).catch((error) => console.error("Project chat mention notification failed:", error.message));
    }
  }
  res.status(201).json({ success: true, data: { message: populatedMessage } });
});
const listChatMessages = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId);
  await project.populate({ path: "chatMessages.author", select: "name role" });
  res.json({ success: true, data: { messages: project.chatMessages.slice(-100), files: project.files.map((file) => ({ _id: file._id, originalName: file.originalName, category: file.category })) } });
});

const parsePublicGithubRepo = (value) => {
  let parsed;
  try { parsed = new URL(String(value || "")); } catch { throw new ErrorHandler("Enter a valid public GitHub repository URL", 400); }
  const parts = parsed.pathname.replace(/\.git\/?$/i, "").split("/").filter(Boolean);
  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com" || parts.length !== 2 || parsed.search || parsed.hash || parts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part))) throw new ErrorHandler("Use a public repository URL like https://github.com/owner/repository", 400);
  return { owner: parts[0], repo: parts[1], url: `https://github.com/${parts[0]}/${parts[1]}` };
};
const githubCache = new Map();
const mapGithubCommits = (commits) => commits.map((commit) => ({
  sha: commit.sha,
  message: commit.commit.message.split("\n")[0] || "(no commit message)",
  author: commit.author?.login || commit.commit.author?.name || "Unknown",
  date: commit.commit.committer?.date || commit.commit.author?.date,
  url: commit.html_url,
})).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

const getGithubProject = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId);
  if (!project.githubRepoUrl) throw new ErrorHandler("Add a GitHub repository link to this project first", 404);
  const parsed = parsePublicGithubRepo(project.githubRepoUrl);
  const page = Number(req.query.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 1000) throw new ErrorHandler("Choose a valid GitHub commit page", 400);
  const cached = githubCache.get(parsed.url);
  if (cached && cached.expires > Date.now()) {
    if (page === 1) return res.json({ success: true, data: cached.data });
    const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ProjectHub" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const response = await fetch(`https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/commits?per_page=100&page=${page}`, { headers, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new ErrorHandler(response.status === 403 ? "GitHub API rate limit reached; try again later" : "Could not load GitHub commits", response.status === 403 ? 429 : 502);
    const commits = await response.json();
    return res.json({ success: true, data: { commits: mapGithubCommits(commits), hasMoreCommits: commits.length === 100 } });
  }
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ProjectHub" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const api = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;
  const fetchJson = async (url) => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new ErrorHandler(response.status === 404 ? "Public GitHub repository not found" : response.status === 403 ? "GitHub API rate limit reached; try again later" : "Could not load GitHub repository data", response.status === 404 ? 404 : response.status === 403 ? 429 : 502);
    return response.json();
  };
  const repo = await fetchJson(api);
  if (repo.private) throw new ErrorHandler("Only public GitHub repositories can be linked", 400);
  const [commits, tree] = await Promise.all([fetchJson(`${api}/commits?per_page=100`), fetchJson(`${api}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`)]);
  const data = { repository: { name: repo.full_name, description: repo.description, defaultBranch: repo.default_branch, stars: repo.stargazers_count, url: repo.html_url }, commits: mapGithubCommits(commits), hasMoreCommits: commits.length === 100, files: (tree.tree || []).filter((entry) => entry.type === "blob").map((entry) => ({ path: entry.path, size: entry.size || 0, url: `${repo.html_url}/blob/${encodeURIComponent(repo.default_branch)}/${entry.path.split("/").map(encodeURIComponent).join("/")}` })), truncated: Boolean(tree.truncated) };
  if (githubCache.size >= 100) githubCache.delete(githubCache.keys().next().value);
  githubCache.set(parsed.url, { data, expires: Date.now() + 5 * 60 * 1000 });
  if (page > 1) {
    const olderCommits = await fetchJson(`${api}/commits?per_page=100&page=${page}`);
    return res.json({ success: true, data: { commits: mapGithubCommits(olderCommits), hasMoreCommits: olderCommits.length === 100 } });
  }
  res.json({ success: true, data });
});
const setGithubProject = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId, true);
  if (req.user.role !== "Student" && req.user.role !== "Admin") throw new ErrorHandler("Only project students can change this repository link", 403);
  const parsed = parsePublicGithubRepo(req.body.url);
  project.githubRepoUrl = parsed.url;
  project.activity.push({ actor: req.user._id, action: "GitHub repository linked", details: parsed.url });
  await project.save();
  githubCache.delete(parsed.url);
  res.json({ success: true, data: { githubRepoUrl: project.githubRepoUrl } });
});

const projectAssistant = asyncHandler(async (req, res) => {
  const project = await projectAccess(req, req.params.projectId);
  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL) throw new ErrorHandler("AI assistant is not configured. Set OPENAI_API_KEY and OPENAI_MODEL on the server.", 503);
  const action = String(req.body.action || "summarize");
  if (!["plan", "breakdown", "summarize", "overdue", "priorities"].includes(action)) throw new ErrorHandler("Choose a valid assistant action", 400);
  const goal = String(req.body.goal || "").trim().slice(0, 1200);
  const today = new Date().toISOString().slice(0, 10);
  const taskContext = project.tasks.map((task) => ({ title: task.title, status: task.status, priority: task.priority, dueDate: task.dueDate, assignee: task.assignee })).slice(0, 150);
  const instructions = "You are a project planning assistant. Use only supplied project data, clearly mark estimates, and do not claim actions were performed. Return JSON with summary (string), tasks (array of {title, description, priority, dueDate}), and suggestions (array of strings). Use priority low, medium, high, or urgent. Use ISO YYYY-MM-DD dates or an empty string. For summarize/overdue/priorities actions, only suggest new tasks when appropriate.";
  const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000), body: JSON.stringify({ model: process.env.OPENAI_MODEL, instructions, input: JSON.stringify({ action, today, goal, project: { title: project.title, description: project.description, deadline: project.deadline }, tasks: taskContext }), max_output_tokens: 1800, text: { format: { type: "json_schema", name: "project_assistant", strict: true, schema: { type: "object", properties: { summary: { type: "string" }, tasks: { type: "array", items: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, priority: { type: "string", enum: ["low", "medium", "high", "urgent"] }, dueDate: { type: "string" } }, required: ["title", "description", "priority", "dueDate"], additionalProperties: false } }, suggestions: { type: "array", items: { type: "string" } } }, required: ["summary", "tasks", "suggestions"], additionalProperties: false } } } }) });
  const result = await response.json();
  if (!response.ok) throw new ErrorHandler(result.error?.message || "AI assistant request failed", response.status === 429 ? 429 : 502);
  const outputText = result.output?.flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text;
  if (!outputText) throw new ErrorHandler("AI returned no usable project advice", 502);
  let advice;
  try { advice = JSON.parse(outputText); } catch { throw new ErrorHandler("AI returned an invalid response; try again", 502); }
  advice.tasks = (advice.tasks || []).slice(0, 25).map((task) => ({ title: String(task.title || "").slice(0, 160), description: String(task.description || "").slice(0, 2000), priority: ["low", "medium", "high", "urgent"].includes(task.priority) ? task.priority : "medium", dueDate: /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate || "") ? task.dueDate : "" })).filter((task) => task.title);
  advice.suggestions = (advice.suggestions || []).slice(0, 12).map((item) => String(item).slice(0, 500));
  res.json({ success: true, data: advice });
});

const helpAssistant = asyncHandler(async (req, res) => {
  const question = String(req.body.question || "").trim().slice(0, 1200);
  if (!question) throw new ErrorHandler("Enter a question for the assistant", 400);
  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL) return res.json({ success: true, data: { answer: fallbackHelpAnswer(question), source: "help" } });
  try {
    const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(12000), body: JSON.stringify({ model: process.env.OPENAI_MODEL, instructions: `You are ProjectHub's concise in-app guide. The current signed-in user is a ${req.user.role}. Help with the project management app, final-year project planning, and common academic project questions. Explain the relevant app section by its visible name. Do not claim to see private records or perform actions. Plain text, practical, warm, under 140 words.`, input: question, max_output_tokens: 300 }) });
    const result = response.ok ? await response.json() : null;
    const answer = result?.output?.flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text?.trim();
    return res.json({ success: true, data: { answer: answer || fallbackHelpAnswer(question), source: answer ? "ai" : "help" } });
  } catch {
    return res.json({ success: true, data: { answer: fallbackHelpAnswer(question), source: "help" } });
  }
});

function fallbackHelpAnswer(question) {
  const q = question.toLowerCase();
  if (/proposal|submit|topic|idea/.test(q)) return "To submit a project idea, open Proposal from the sidebar or workspace navigation. Add a clear title, problem statement, goals, and a short approach, then submit it for review. You can update it later if your supervisor requests changes.";
  if (/upload|file|document|report/.test(q)) return "Open Upload (or Project files for faculty) to add project documents. Choose the file category, select your files, and upload. If an upload fails, check the file size and connection, then retry.";
  if (/supervisor|mentor|assign/.test(q)) return "Students can browse Supervisors to see faculty profiles and send a request. Admins manage mentor assignments in Mentor matches. Check Notifications or Requests for updates.";
  if (/deadline|milestone|due date|calendar/.test(q)) return "Use Milestones in the admin workspace to manage project deadlines. In your project workspace, add due dates to tasks and milestones to see them on the timeline.";
  if (/task|plan|progress|project workspace|board/.test(q)) return "Open Project workspace to organize tasks on the board, assign owners, set priorities and due dates, add subtasks, and track milestones. Drag a task between columns to update its status.";
  if (/meeting|supervision/.test(q)) return "Open Meetings to request or review supervisor meetings. Include a clear agenda and choose a few suitable times; check Notifications for updates.";
  if (/feedback|review|grade/.test(q)) return "Students can find supervisor comments in Feedback. Faculty can open a student's project or file to review submitted work and share feedback.";
  if (/group|team|invite/.test(q)) return "Open Groups to create or join a project team and manage invitations. Your available actions depend on your role and the group settings.";
  if (/profile|password|account|email/.test(q)) return "Open Profile to review your account details. Use the sign-out button in the workspace header when you're done. If you cannot sign in, choose Forgot password on the login page.";
  return "I couldn't reach the AI service just now, but I can still help with proposals, supervisors, uploads, project tasks, meetings, groups, deadlines, and feedback. Tell me which part you're working on, or choose a common question below.";
}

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
  const [byStatus, byDepartment, bySupervisor, byTaskStatus, taskWorkload, projectHealth, taskHours] = await Promise.all([
    Project.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Project.aggregate([{ $lookup: { from: "users", localField: "student", foreignField: "_id", as: "student" } }, { $unwind: "$student" }, { $group: { _id: "$student.department", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Project.aggregate([{ $group: { _id: "$supervisor", count: { $sum: 1 } } }, { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "supervisor" } }, { $unwind: { path: "$supervisor", preserveNullAndEmptyArrays: true } }, { $project: { _id: 0, supervisor: "$supervisor.name", count: 1 } }, { $sort: { count: -1 } }]),
    Project.aggregate([{ $unwind: "$tasks" }, { $group: { _id: "$tasks.status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Project.aggregate([{ $unwind: "$tasks" }, { $group: { _id: "$tasks.assignee", count: { $sum: 1 } } }, { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "assignee" } }, { $unwind: { path: "$assignee", preserveNullAndEmptyArrays: true } }, { $project: { _id: 0, assignee: { $ifNull: ["$assignee.name", "Unassigned"] }, count: 1 } }, { $sort: { count: -1 } }]),
    Project.aggregate([{ $unwind: { path: "$tasks", preserveNullAndEmptyArrays: true } }, { $group: { _id: "$_id", title: { $first: "$title" }, total: { $sum: { $cond: [{ $ifNull: ["$tasks._id", false] }, 1, 0] } }, completed: { $sum: { $cond: [{ $eq: ["$tasks.status", "done"] }, 1, 0] } }, overdue: { $sum: { $cond: [{ $and: [{ $ne: ["$tasks.status", "done"] }, { $ne: ["$tasks.dueDate", null] }, { $lt: ["$tasks.dueDate", new Date()] }] }, 1, 0] } } } }, { $project: { _id: 0, project: "$title", total: 1, completed: 1, overdue: 1, health: { $cond: [{ $eq: ["$total", 0] }, "not started", { $cond: [{ $gt: ["$overdue", 0] }, "at risk", { $cond: [{ $eq: ["$completed", "$total"] }, "complete", "on track"] }] }] } } }, { $sort: { overdue: -1, total: -1 } }]),
    Project.aggregate([{ $unwind: "$tasks" }, { $unwind: "$tasks.timeEntries" }, { $group: { _id: "$tasks.timeEntries.user", hours: { $sum: "$tasks.timeEntries.hours" } } }, { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } }, { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } }, { $project: { _id: 0, member: { $ifNull: ["$user.name", "Unknown"] }, hours: 1 } }, { $sort: { hours: -1 } }]),
  ]);
  res.json({ success: true, data: { byStatus, byDepartment, bySupervisor, byTaskStatus, taskWorkload, projectHealth, taskHours } });
});

const loadCalendarEvents = async (req) => {
  const Deadline = require("../models/deadline");
  const MeetingRequest = require("../models/meetingRequest");
  const user = req.user;
  const assignedStudents = user.role === "Teacher" ? await User.find({ supervisor: user._id }).distinct("_id") : [];
  const projectQuery = user.role === "Admin" ? {} : user.role === "Teacher"
    ? { $or: [{ supervisor: user._id }, { student: { $in: assignedStudents } }, { teamMembers: { $in: assignedStudents } }] }
    : { $or: [{ student: user._id }, { teamMembers: user._id }] };
  const projects = await Project.find(projectQuery).select("_id title deadline tasks._id tasks.title tasks.dueDate tasks.status").lean();
  const projectIds = projects.map((project) => project._id);
  const deadlineQuery = user.role === "Admin" ? {} : { $or: [{ project: null }, { project: { $in: projectIds } }] };
  const deadlines = await Deadline.find(deadlineQuery).select("_id name dueDate project").populate("project", "title").sort({ dueDate: 1 }).lean();
  const meetingQuery = user.role === "Admin" ? {} : user.role === "Teacher" ? { supervisor: user._id } : { student: user._id };
  const meetings = await MeetingRequest.find(meetingQuery).select("_id requestedAt startAt endAt status").lean();
  return [
    ...projects.filter((project) => project.deadline).map((project) => ({ id: `project-${project._id}`, title: `${project.title} deadline`, date: project.deadline, kind: "Project deadline" })),
    ...projects.flatMap((project) => (project.tasks || []).filter((task) => task.dueDate && task.status !== "done").map((task) => ({ id: `task-${project._id}-${task._id}`, title: `${task.title} · ${project.title}`, date: task.dueDate, kind: "Task due" }))),
    ...deadlines.map((deadline) => ({ id: `deadline-${deadline._id}`, title: deadline.name, date: deadline.dueDate, kind: deadline.project?.title || "General deadline" })),
    ...meetings.map((meeting) => ({ id: `meeting-${meeting._id}`, title: `Project meeting (${meeting.status})`, date: meeting.startAt || meeting.requestedAt, endAt: meeting.endAt, kind: "Project meeting" })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
};

const calendar = asyncHandler(async (req, res) => {
  const events = await loadCalendarEvents(req);
  const escape = (value) => String(value || "").replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\r?\n/g, "\\n");
  const stamp = (date) => new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ProjectHub//Calendar//EN", ...events.flatMap((event) => ["BEGIN:VEVENT", `UID:${event.id}@projecthub`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(event.date)}`, ...(event.endAt ? [`DTEND:${stamp(event.endAt)}`] : []), `SUMMARY:${escape(event.title)}`, "END:VEVENT"]), "END:VCALENDAR"];
  res.type("text/calendar").set("Content-Disposition", "attachment; filename=projecthub-calendar.ics").send(lines.join("\r\n"));
});

const calendarEvents = asyncHandler(async (req, res) => {
  const events = (await loadCalendarEvents(req)).map(({ id, ...event }) => event);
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

module.exports = { addMilestone, updateMilestone, contribute, setContributionApproval, setRubric, peerReview, projectWorkspace, createTask, updateTask, addTaskComment, addTaskSubtask, updateTaskSubtask, addTaskTime, deleteTask, archive, reports, calendar, calendarEvents, listAnnouncements, getPreferences, updatePreferences, createAnnouncement, sendChatMessage, listChatMessages, getGithubProject, setGithubProject, projectAssistant, helpAssistant };
