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
    githubRepoUrl: { type: String, trim: true, maxlength: 300, default: "" },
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
    tasks: [new mongoose.Schema({
        title: { type: String, required: true, trim: true, maxlength: 160 },
        description: { type: String, trim: true, maxlength: 2000, default: "" },
        status: { type: String, enum: ["todo", "in_progress", "review", "done"], default: "todo" },
        priority: { type: String, enum: ["low", "medium", "high", "urgent"], default: "medium" },
        dueDate: { type: Date, default: null },
        assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        dependsOn: [{ type: mongoose.Schema.Types.ObjectId }],
        attachments: [{ type: mongoose.Schema.Types.ObjectId }],
        recurring: { type: String, enum: ["none", "weekly", "monthly"], default: "none" },
        subtasks: [new mongoose.Schema({
            title: { type: String, required: true, trim: true, maxlength: 160 },
            completed: { type: Boolean, default: false },
            createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        }, { timestamps: true })],
        comments: [new mongoose.Schema({
            author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
            body: { type: String, required: true, trim: true, maxlength: 1000 },
        }, { timestamps: true })],
        timeEntries: [new mongoose.Schema({
            user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
            hours: { type: Number, required: true, min: 0.1, max: 24 },
            note: { type: String, trim: true, maxlength: 500, default: "" },
            date: { type: Date, default: Date.now },
        }, { timestamps: true })],
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    }, { timestamps: true })],
    milestones: [new mongoose.Schema({
        title: { type: String, required: true, trim: true, maxlength: 120 },
        description: { type: String, trim: true, maxlength: 1000, default: "" },
        dueDate: { type: Date, required: true },
        status: { type: String, enum: ["planned", "in_progress", "submitted", "completed", "blocked"], default: "planned" },
        completedAt: Date,
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        approvedAt: Date,
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    }, { timestamps: true })],
    rubricScores: [new mongoose.Schema({
        criterion: { type: String, required: true, trim: true, maxlength: 120 },
        score: { type: Number, required: true, min: 0 },
        maxScore: { type: Number, default: 100, min: 1 },
        comment: { type: String, trim: true, maxlength: 1000, default: "" },
        assessedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    }, { timestamps: true })],
    contributions: [new mongoose.Schema({
        student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        description: { type: String, required: true, trim: true, maxlength: 1000 },
        hours: { type: Number, min: 0, max: 1000, default: 0 },
        date: { type: Date, default: Date.now },
        approved: { type: Boolean, default: false },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    }, { timestamps: true })],
    peerReviews: [new mongoose.Schema({
        reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        reviewee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        score: { type: Number, required: true, min: 1, max: 5 },
        comment: { type: String, trim: true, maxlength: 1000, default: "" },
    }, { timestamps: true })],
    activity: [new mongoose.Schema({
        actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        action: { type: String, required: true, maxlength: 120 },
        details: { type: String, maxlength: 1000, default: "" },
    }, { timestamps: true })],
    chatMessages: [new mongoose.Schema({
        author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        body: { type: String, required: true, trim: true, maxlength: 1500 },
        attachments: [{ type: mongoose.Schema.Types.ObjectId }],
    }, { timestamps: true })],
    deadline: {
        type: Date,
    }
}, {
    timestamps: true,
});

// NOTE: Indexing for better query performance

projectSchema.index({student: 1});
projectSchema.index({teamMembers: 1});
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
