const User = require("../models/User");

const createUser = async (userData) => {
  const user = new User(userData);
  return user.save();
};

const updateUser = async (id, updateData) =>
  User.findByIdAndUpdate(id, updateData, {
    new: true,
    runValidators: true,
  }).select("-password");

const getUserById = async (id) => {
  return await User.findById(id).select(
    "-password -resetPasswordToken -resetPasswordExpires",
  );
};

const deleteUser = async (id) => {
  const session = await User.startSession();
  let deletedUser;
  const cloudFilesToDelete = [];

  try {
    await session.withTransaction(async () => {
      const user = await User.findById(id).session(session);
      if (!user) {
        const error = new Error("User not found");
        error.statusCode = 404;
        throw error;
      }
      if (user.role === "Admin") {
        // Write a shared set of admin documents inside the transaction so concurrent
        // admin deletions conflict instead of both passing a stale count check.
        await User.updateMany({ role: "Admin" }, { $inc: { adminRosterVersion: 1 } }, { session });
        if (await User.countDocuments({ role: "Admin" }).session(session) <= 1) {
          const error = new Error("The last administrator account cannot be deleted");
          error.statusCode = 403;
          throw error;
        }
      }

      if (user.role === "Teacher") {
        await User.updateMany(
          { role: "Student", supervisor: user._id },
          { $set: { supervisor: null } },
          { session },
        );
        const Project = require("../models/project");
        await Project.updateMany({ supervisor: user._id }, { $set: { supervisor: null } }, { session });
      }

      if (user.role === "Student") {
        await User.updateMany(
          { role: "Teacher" },
          { $pull: { assignedStudents: user._id } },
          { session },
        );
        const Project = require("../models/project");
        const Team = require("../models/team");
        const SupervisorRequest = require("../models/supervisorRequest");
        const Notification = require("../models/notification");
        const Deadline = require("../models/deadline");
        const MeetingRequest = require("../models/meetingRequest");
        const individualProjects = await Project.find({ student: user._id, team: null }).select("_id files").session(session);
        const projectsToDelete = [...individualProjects];
        for (const project of individualProjects) cloudFilesToDelete.push(...project.files.filter((file) => file.cloudinaryPublicId).map((file) => ({ publicId: file.cloudinaryPublicId, resourceType: file.cloudinaryResourceType || "raw" })));
        await Project.deleteMany({ _id: { $in: individualProjects.map((project) => project._id) } }, { session });
        const teams = await Team.find({ members: user._id }).session(session);
        for (const team of teams) {
          const remainingMembers = team.members.filter((memberId) => String(memberId) !== String(user._id));
          await Team.updateOne({ _id: team._id }, { $pull: { members: user._id, invites: { student: user._id } } }, { session });
          if (!remainingMembers.length) {
            const project = team.project ? await Project.findById(team.project).select("_id files").session(session) : null;
            if (project) {
              projectsToDelete.push(project);
              cloudFilesToDelete.push(...project.files.filter((file) => file.cloudinaryPublicId).map((file) => ({ publicId: file.cloudinaryPublicId, resourceType: file.cloudinaryResourceType || "raw" })));
            }
            await Team.deleteOne({ _id: team._id }, { session });
          } else {
            const newLeader = String(team.leader) === String(user._id) ? remainingMembers[0] : team.leader;
            await Team.updateOne({ _id: team._id }, { $set: { members: remainingMembers, leader: newLeader } }, { session });
            if (team.project) await Project.updateOne({ _id: team.project }, { $set: { teamMembers: remainingMembers, student: newLeader } }, { session });
          }
        }
        const projectIds = [...new Set(projectsToDelete.map((project) => String(project._id)))];
        await Project.deleteMany({ _id: { $in: projectIds } }, { session });
        await Deadline.deleteMany({ project: { $in: projectIds } }, { session });
        await MeetingRequest.deleteMany({ $or: [{ student: user._id }, { project: { $in: projectIds } }] }, { session });
        await SupervisorRequest.deleteMany({ student: user._id }, { session });
        await Notification.deleteMany({ user: user._id }, { session });
      }

      if (user.role === "Teacher") {
        const SupervisorRequest = require("../models/supervisorRequest");
        const Team = require("../models/team");
        const admin = await User.findOne({ role: "Admin" }).select("_id").session(session);
        if (admin) await Team.updateMany({ createdBy: user._id }, { $set: { createdBy: admin._id } }, { session });
        const MeetingRequest = require("../models/meetingRequest");
        await MeetingRequest.deleteMany({ supervisor: user._id }, { session });
        await SupervisorRequest.deleteMany({ supervisor: user._id }, { session });
      }

      await user.deleteOne({ session });
      deletedUser = user;
    });
  } finally {
    await session.endSession();
  }

  if (cloudFilesToDelete.length) {
    const { deleteCloudFile } = require("./cloudStorageService");
    await Promise.allSettled(cloudFilesToDelete.map(deleteCloudFile));
  }

  return deletedUser;
};

const assignSupervisor = async (studentId, supervisorId, options = {}) => {
  const ownsSession = !options.session;
  const session = options.session || await User.startSession();
  let previousSupervisorId = null;

  try {
    const performAssignment = async () => {
      const student = await User.findById(studentId).session(session);
      if (!student || student.role !== "Student") {
        const error = new Error("Student not found");
        error.statusCode = 404;
        throw error;
      }

      previousSupervisorId = student.supervisor ? String(student.supervisor) : null;
      if (previousSupervisorId === (supervisorId ? String(supervisorId) : null)) return;

      if (previousSupervisorId && supervisorId) {
        const error = new Error("Remove the current supervisor before assigning a new one");
        error.statusCode = 400;
        throw error;
      }

      if (supervisorId) {
        const teacher = await User.findById(supervisorId).session(session);
        if (!teacher || teacher.role !== "Teacher") {
          const error = new Error("Supervisor not found");
          error.statusCode = 404;
          throw error;
        }

        const assignedCount = await User.countDocuments({
          role: "Student",
          supervisor: teacher._id,
          _id: { $ne: student._id },
        }).session(session);
        if (assignedCount >= Number(teacher.maxStudents || 0)) {
          const error = new Error(`${teacher.name} has reached their student capacity`);
          error.statusCode = 400;
          throw error;
        }

        await User.updateOne(
          { _id: teacher._id, role: "Teacher", assignedStudents: { $ne: student._id } },
          { $addToSet: { assignedStudents: student._id } },
          { session },
        );
      }

      if (previousSupervisorId) {
        await User.updateOne(
          { _id: previousSupervisorId, role: "Teacher" },
          { $pull: { assignedStudents: student._id } },
          { session },
        );
      }

      student.supervisor = supervisorId || null;
      await student.save({ session });
      const Project = require("../models/project");
      await Project.updateMany(
        { student: student._id, team: null, supervisor: null },
        { $set: { supervisor: supervisorId || null } },
        { session },
      );
    };
    if (ownsSession) await session.withTransaction(performAssignment);
    else await performAssignment();
  } finally {
    if (ownsSession) await session.endSession();
  }

  if (options.returnUpdated === false) return null;
  const updatedStudent = await User.findById(studentId)
    .select("-password -resetPasswordToken -resetPasswordExpires")
    .populate("supervisor", "name email department role");
  const updatedTeacher = supervisorId
    ? await User.findById(supervisorId).select("-password -resetPasswordToken -resetPasswordExpires")
    : null;
  const previousTeacher = previousSupervisorId && previousSupervisorId !== (supervisorId ? String(supervisorId) : null)
    ? await User.findById(previousSupervisorId).select("-password -resetPasswordToken -resetPasswordExpires")
    : null;
  return { student: updatedStudent, teacher: updatedTeacher, previousTeacher };
};

const getAllUsers = async ({ page = 1, limit = 50 } = {}) => {
  const query = { role: { $ne: "Admin" } };
  const [users, total] = await Promise.all([User.find(query)
    .select("-password -resetPasswordToken -resetPasswordExpires")
    .populate("supervisor", "name email department role")
    .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), User.countDocuments(query)]);
  return { users, page, limit, total, pages: Math.ceil(total / limit) };
};

module.exports = {
  createUser,
  updateUser,
  getUserById,
  deleteUser,
  getAllUsers,
  assignSupervisor,
};
