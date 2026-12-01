const SupervisorRequest = require("../models/supervisorRequest.js");
const User = require("../models/User.js");
const { ErrorHandler } = require("../middlewares/error.js");

const createRequest = async (requestData) => {
  const message =
    typeof requestData.message === "string" ? requestData.message.trim() : "";
  if (!message || message.length > 250)
    throw new ErrorHandler(
      "Please provide a message between 1 and 250 characters",
      400,
    );
  const student = await User.findById(requestData.student);
  if (!student || student.role !== "Student")
    throw new ErrorHandler("Student not found", 404);
  if (student.supervisor)
    throw new ErrorHandler("You already have a supervisor assigned", 400);

  const existingRequest = await SupervisorRequest.findOne({
    student: requestData.student,
    status: "pending",
  });

  if (existingRequest) {
    throw new ErrorHandler(
      "You already have a pending supervisor request. Please wait for a response.",
      409,
    );
  }

  const request = await SupervisorRequest.create({ ...requestData, message });

  return request;
};

const getPendingRequests = (supervisorId) =>
  SupervisorRequest.find({ supervisor: supervisorId, status: "pending" })
    .populate("student", "name email department")
    .sort({ createdAt: 1 });

const getRequestHistory = (supervisorId) =>
  SupervisorRequest.find({
    supervisor: supervisorId,
    status: { $in: ["accepted", "rejected"] },
  })
    .populate("student", "name email department")
    .sort({ updatedAt: -1, createdAt: -1 });

const getStudentPendingRequest = (studentId) =>
  SupervisorRequest.findOne({ student: studentId, status: "pending" })
    .populate("supervisor", "name email department")
    .sort({ createdAt: -1 });

const respondToRequest = async (requestId, supervisorId, status, session) => {
  const request = await SupervisorRequest.findOneAndUpdate(
    { _id: requestId, supervisor: supervisorId, status: "pending" },
    { $set: { status } },
    { new: true, runValidators: true, session },
  ).populate("student", "name email department");
  return request;
};

const resolveOtherStudentRequests = (studentId, exceptRequestId, session) =>
  SupervisorRequest.updateMany(
    { student: studentId, _id: { $ne: exceptRequestId }, status: "pending" },
    { $set: { status: "rejected" } },
    { session },
  );

module.exports = {
  createRequest,
  getPendingRequests,
  getRequestHistory,
  getStudentPendingRequest,
  respondToRequest,
  resolveOtherStudentRequests,
};
