const asyncHandler = require("../middlewares/asyncHandler");
const {ErrorHandler} = require("../middlewares/error");
const User = require('../models/User');
const generateForgotPasswordEmailTemplate = require("../utils/emailTemplates");
const sendEmail = require("../services/emailService");
const generateToken = require('../utils/generateToken');
const { getAuthCookieOptions } = require('../utils/generateToken');
const crypto = require('crypto');
const userServices = require("../services/userServices");

// Register User

const registerUser = asyncHandler(async (req, res, next)=>{
    const { name, email, password, role, department, rollNo, maxStudents, experties } = req.body;
    if (!name || !email || !password || !["Student", "Teacher"].includes(role)) {
        return next(new ErrorHandler("Provide name, email, password and a Student or Teacher role", 400));
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    if (role === "Student" && (!department || !rollNo)) return next(new ErrorHandler("Students need a department and roll number", 400));
    const normalizedExperties = Array.isArray(experties) ? experties.map((item) => String(item).trim()).filter(Boolean) : String(experties || "").split(",").map((item) => item.trim()).filter(Boolean);
    if (role === "Teacher" && (!department || !normalizedExperties.length || !Number.isInteger(Number(maxStudents)) || Number(maxStudents) < 1)) {
        return next(new ErrorHandler("Teachers need a department, expertise and a positive student capacity", 400));
    }
    const user = await userServices.createUser({
        name, email: normalizedEmail, password, role, department,
        ...(role === "Student" ? { rollNo: String(rollNo).trim().toUpperCase() } : { maxStudents: Number(maxStudents), experties: normalizedExperties }),
    });
    const safeUser = user.toObject();
    delete safeUser.password;
    res.status(201).json({ success: true, user: safeUser, message: `${role} account created successfully` });
});

const login = asyncHandler(async (req, res, next) => {
    const {email, password, role} = req.body;
    if(!email || !password || !role){
        return next(new ErrorHandler("Please provide all required fields", 400));
    }
    const user = await User.findOne({email, role}).select("+password");
    if(!user){
        return next(new ErrorHandler("Invalid email, password or role", 401))
    }
    const isPasswordMatched = await user.comparePassword(password);
    
    if(!isPasswordMatched){
        return next(new ErrorHandler("Invalid email, password or role", 401))
    }
    generateToken(user, 200, "Logged in successfully", res, req);
});

const getUser = asyncHandler(async (req, res, next) => {
    const user = req.user;

    res.status(200).json({
        success: true,
        user,
    });
});

const logout = asyncHandler(async (req, res, next) => {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    res.status(200).clearCookie("token", getAuthCookieOptions(req)).json({
        success: true,
        message: "Logged out successfully",
    })
});

const forgotPassword = asyncHandler(async (req, res, next) => {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const user = email ? await User.findOne({ email }) : null;
    const genericResponse = {
        success: true,
        message: "If that email exists, we sent a link.",
    };
    if (!user) return res.status(200).json(genericResponse);

    const resetToken = user.getResetPasswordToken();

    await user.save({ validateBeforeSave: false });

    const resetPasswordUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`

    const message = generateForgotPasswordEmailTemplate(resetPasswordUrl);

    try {
        await sendEmail({
            to: user.email,
            subject: "FYP SYSTEM - 🔐 PASSWORD Reset Request",
            message,
        });
        res.status(200).json(genericResponse);
    } catch (error) {
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        await user.save({ validateBeforeSave: false });
        // Keep the response identical for existing and unknown accounts.
        console.error("Password reset email could not be sent:", error.message);
        return res.status(200).json(genericResponse);
    }
});

const resetPassword = asyncHandler(async (req, res, next) => {
    const {token} = req.params;
    const resetPasswordToken = crypto.createHash("sha256").update(token).digest("hex");

    const user = await User.findOne({
        resetPasswordToken,
        resetPasswordExpires: { $gt: Date.now() },
    });

    if(!user){
        return next(new ErrorHandler("Invalid or expired password reset token", 400));
    }

    if(!req.body.password || !req.body.confirmPassword){
        return next(new ErrorHandler("Please provide all required fields", 400));
    }
    
    if(req.body.password !== req.body.confirmPassword){
        return next(new ErrorHandler("Password and Confirm Password do not match", 400));
    }

    user.password = req.body.password;
    user.passwordChangedAt = new Date();
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;

    await user.save();

    generateToken(user, 200, "Password reset successful", res, req);
});

const updateProfile = asyncHandler(async (req, res, next) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!name || name.length > 50 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return next(new ErrorHandler("Provide a valid name and email address", 400));
    }
    const existing = await User.findOne({ email, _id: { $ne: req.user._id } });
    if (existing) return next(new ErrorHandler("An account already uses this email address", 409));
    const user = await User.findByIdAndUpdate(req.user._id, { $set: { name, email } }, { new: true, runValidators: true });
    res.status(200).json({ success: true, user, message: "Profile updated successfully" });
});

const changePassword = asyncHandler(async (req, res, next) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword || !confirmPassword) return next(new ErrorHandler("Complete all password fields", 400));
    if (newPassword.length < 8) return next(new ErrorHandler("New password must be at least 8 characters", 400));
    if (newPassword !== confirmPassword) return next(new ErrorHandler("New password and confirmation do not match", 400));
    const user = await User.findById(req.user._id).select("+password");
    if (!user || !(await user.comparePassword(currentPassword))) return next(new ErrorHandler("Current password is incorrect", 400));
    user.password = newPassword;
    user.passwordChangedAt = new Date();
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    const safeUser = user.toObject();
    delete safeUser.password;
    delete safeUser.resetPasswordToken;
    delete safeUser.resetPasswordExpires;
    res.status(200).json({ success: true, user: safeUser, message: "Password changed successfully" });
});

const deleteUser = asyncHandler(async (req, res, next) => {
    const { id } = req.params;

    if (req.user.role !== "Admin" && req.user._id.toString() !== id) {
        return next(new ErrorHandler("You are not authorized to delete this user", 403));
    }

    if (req.user.role !== "Admin") {
        if (!req.body.password) return next(new ErrorHandler("Confirm your password to delete your account", 400));
        const currentUser = await User.findById(req.user._id).select("+password");
        if (!currentUser || !(await currentUser.comparePassword(req.body.password))) return next(new ErrorHandler("Password is incorrect", 401));
    }

    let deletedUser;
    try { deletedUser = await userServices.deleteUser(id); }
    catch (error) { return next(new ErrorHandler(error.message || "User could not be deleted", error.statusCode || 500)); }

    res.status(200).json({
        success: true,
        message: "User deleted successfully",
        deletedUser
    });
});

module.exports = {
    registerUser,
    login,
    getUser,
    logout,
    forgotPassword,
    resetPassword,
    updateProfile,
    changePassword,
    deleteUser
};
