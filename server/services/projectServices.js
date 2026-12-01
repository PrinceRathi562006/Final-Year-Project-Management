const { ErrorHandler } = require("../middlewares/error.js");
const mongoose = require("mongoose");

const Project = require("../models/project.js");
const { uploadBuffer, deleteCloudFile } = require("./cloudStorageService.js");

const getProjectByStudent = async(studentId) => {
    return await Project.findOne({ $or: [{ student: studentId }, { teamMembers: studentId }] }).sort({createdAt: -1});
}

const getProjectsByStudent = async (studentId) => Project.find({ $or: [{ student: studentId }, { teamMembers: studentId }] })
    .populate("supervisor", "name email department")
    .sort({ createdAt: -1 });

const createProject = async(projectData) => {
    const project = new Project(projectData);
    await project.save();
    return project;
};

const getProjectById = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw new ErrorHandler("Invalid project ID", 400);
    const project = await Project.findById(id).populate("student", "name email").populate("supervisor", "name email");

    if(!project){
        throw new ErrorHandler("Project not found", 404);
    }
    return project;
}

const addFilesToProject = async (projectId, files) => {
    const project = await Project.findById(projectId);

    if(!project) {
        throw new ErrorHandler("Project not found", 400);
    }

    const uploaded = [];
    const versionUpdates = new Map();
    try {
        for (const file of files) {
            const category = ["proposal", "report", "ppt", "code", "other"].includes(file.category) ? file.category : "other";
            const originalName = String(file.originalname || "Project file").trim();
            const normalizedName = originalName.toLowerCase();
            const counterKey = `${category}:${normalizedName}`;
            const counter = project.fileVersionCounters.find((entry) => entry.category === category && entry.originalName.toLowerCase() === normalizedName);
            const historicalMax = project.files.filter((entry) => entry.category === category && entry.originalName.toLowerCase() === normalizedName).reduce((highest, entry) => Math.max(highest, Number(entry.version) || 1), 0);
            const version = (versionUpdates.get(counterKey) ?? Math.max(counter?.latestVersion || 0, historicalMax)) + 1;
            versionUpdates.set(counterKey, version);
            const safeBase = originalName.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || "project-file";
            const cloudFile = await uploadBuffer(file.buffer, {
                folder: `project-hub/projects/${projectId}`,
                publicId: `${safeBase}-v${version}-${Date.now()}-${Math.round(Math.random() * 1e9)}`,
                resourceType: "auto",
            });
            uploaded.push({
                fileType: file.mimetype || "application/octet-stream",
                fileUrl: "cloudinary://authenticated",
                storageProvider: "cloudinary",
                cloudinaryDeliveryType: "authenticated",
                cloudinaryPublicId: cloudFile.public_id,
                cloudinaryResourceType: cloudFile.resource_type,
                originalName,
                category,
                version,
                uploadedAt: new Date(),
                uploadedBy: file.uploadedBy || null,
            });
        }
        project.files.push(...uploaded);
        for (const [counterKey, latestVersion] of versionUpdates) {
            const [category, ...nameParts] = counterKey.split(":");
            const originalName = nameParts.join(":");
            const counter = project.fileVersionCounters.find((entry) => entry.category === category && entry.originalName.toLowerCase() === originalName);
            if (counter) counter.latestVersion = latestVersion;
            else project.fileVersionCounters.push({ category, originalName, latestVersion });
        }
        await project.save();
        return project;
    } catch (error) {
        await Promise.allSettled(uploaded.map((file) => deleteCloudFile({ publicId: file.cloudinaryPublicId, resourceType: file.cloudinaryResourceType })));
        throw error;
    }
}

const getAllProjects = async () => Project.find()
    .populate("student", "name email department")
    .populate("supervisor", "name email")
    .populate("teamMembers", "name email rollNo department supervisor")
    .populate({ path: "team", populate: [
        { path: "leader", select: "name email rollNo department" },
        { path: "members", select: "name email rollNo department supervisor", populate: { path: "supervisor", select: "name email department" } },
    ] })
    .sort({ createdAt: -1 });

module.exports = {getProjectByStudent, getProjectsByStudent, createProject, getProjectById, addFilesToProject, getAllProjects};
