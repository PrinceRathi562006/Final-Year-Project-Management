const { ErrorHandler } = require("../middlewares/error.js");
const mongoose = require("mongoose");

const Project = require("../models/project.js");

const getProjectByStudent = async(studentId) => {
    return await Project.findOne({student: studentId}).sort({createdAt: -1});
}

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

    const fileMetaData = files.map((file) => ({
        fileType: file.mimetype,
        fileUrl: file.path,
        originalName: file.originalname,
        uploadedAt: new Date(),
    }));

    project.files.push(...fileMetaData);

    await project.save();

    return project;
}

const getAllProjects = async () => Project.find()
    .populate("student", "name email department")
    .populate("supervisor", "name email")
    .sort({ createdAt: -1 });

module.exports = {getProjectByStudent, createProject, getProjectById, addFilesToProject, getAllProjects};
