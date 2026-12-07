const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, "Name is required"],
        trim: true,
        maxLength: [50, "Name cannot exceed 50 characters"]
    },
    email: {
        type: String,
        required: [true, "Email is required"],
        unique: true,
        lowercase: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please enter a valid email address"]
    },
    password: {
        type: String,
        required: [true, "Password is required"],
        select: false,
        minLength: [8, "Password must be at least 8 characters long"]
    },
    role: {
        type: String,
        default: "Student",
        enum: ["Student", "Teacher", "Admin"]
    },
    resetPasswordToken: String,
    resetPasswordExpires: Date,
    passwordChangedAt: Date,
    tokenVersion: { type: Number, default: 0 },
    adminRosterVersion: { type: Number, default: 0, select: false },

    department: {
        type: String,
        trim: true,
        default: null
    },
    rollNo: { type: String, trim: true, uppercase: true, sparse: true, unique: true, maxlength: 30 },
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null },
    experties: {
        type: [String],
        default: []
    },
    maxStudents: {
        type: Number,
        default: 10,
        min: [1, "Minimum Student must be at least 1"]
    },
    assignedStudents: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User"
        }
    ],
    supervisor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    project: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Project",
        default: null
    },
    notificationPreferences: {
        projectEmails: { type: Boolean, default: true },
    },
},{
    timestamps: true,
});

userSchema.pre("save", async function(){
    if(!this.isModified("password")){
        return;
    }
    this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.generateToken = function(){
    return jwt.sign({ id: this.id, tokenVersion: this.tokenVersion || 0 }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRE,
    })
};

userSchema.methods.comparePassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
}

userSchema.methods.getResetPasswordToken = function(){
    const resetToken = crypto.randomBytes(20).toString("hex");

    this.resetPasswordToken = crypto.createHash("sha256").update(resetToken).digest("hex");

    this.resetPasswordExpires = Date.now() + 15 * 60 * 1000;

    return resetToken;
};

const User = mongoose.model("User", userSchema);
module.exports = User;
