const mongoose = require("mongoose");

const projectSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: [true, "Student ID is required"]
    },
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null },
    teamMembers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    supervisor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
    },
    title: {
        type: String,
        maxlength: [200, "Title cannot be more than 200 characters"],
        required: [true, "Project title is required"],
        trim: true,
    },
    description: {
        type: String,
        maxlength: [2000, "Description cannot be more than 2000 characters"],
        required: [true, "Project description is required"],
        trim: true,
    },
    status: {
        type: String,
        default: "pending",
        enum: ["pending", "approved", "rejected", "completed"],
    },
    remarks: {
        type: String,
        trim: true,
        maxlength: [750, "Project review remarks cannot exceed 750 characters"],
        default: "",
    },
    files: [
        {
            fileType: {
                type: String,
                required: true,
            },
            fileUrl: {
                type: String,
                required: true,
            },
            storageProvider: {
                type: String,
                enum: ["local", "cloudinary"],
                default: "local",
            },
            cloudinaryDeliveryType: { type: String, enum: ["upload", "authenticated"], default: "upload" },
            cloudinaryPublicId: String,
            cloudinaryResourceType: String,
            originalName: {
                type: String,
                required: true,
            },
            category: {
                type: String,
                enum: ["proposal", "report", "ppt", "code", "other"],
                default: "other",
            },
            version: {
                type: Number,
                min: 1,
                default: 1,
            },
            uploadedAt: {
                type: Date,
                default: Date.now,
            },
            uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        }
    ],
    fileVersionCounters: [new mongoose.Schema({
        category: { type: String, enum: ["proposal", "report", "ppt", "code", "other"], required: true },
        originalName: { type: String, required: true },
        latestVersion: { type: Number, min: 1, required: true },
    }, { _id: false })],
    feedback: [new mongoose.Schema({
            supervisorId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User",
                required: true,
            },
            type: {
                type: String,
                enum: ["positive", "negative", "general"],
                default: "general",
            },
            title: {
                type: String,
                required: true,
            },
            message: {
                type: String,
                required: true,
                maxlength: [1000, "Feedback message cannot more than 1000 characters"]
            },
        }, { timestamps: true })],
    deadline: {
        type: Date,
    }
}, {
    timestamps: true,
});

// NOTE: Indexing for better query performance

projectSchema.index({student: 1});
projectSchema.index({supervisor: 1});
projectSchema.index({status: 1});
projectSchema.set("toJSON", { transform: (_document, value) => {
    for (const file of value.files || []) {
        delete file.fileUrl;
        delete file.cloudinaryPublicId;
        delete file.cloudinaryResourceType;
        delete file.cloudinaryDeliveryType;
    }
    return value;
} });

const Project = mongoose.models.Project || mongoose.model("Project", projectSchema);
module.exports = Project;
