const express = require('express');
const {
    registerUser,
    login,
    getUser,
    logout,
    forgotPassword,
    resetPassword,
    updateProfile,
    changePassword,
    deleteUser
} = require('../controllers/authController.js');
const {isAuthenticated, isAuthorized} = require('../middlewares/authMiddleware.js');
const { rateLimit } = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');

const router = express.Router();
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email || "").trim().toLowerCase()}`,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many attempts. Please try again in 15 minutes.' },
});
const forgotPasswordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email || "").trim().toLowerCase()}`,
    message: { success: false, message: 'Too many attempts. Please try again in 15 minutes.' },
});
const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many reset attempts. Please try again in 15 minutes.' },
});

router.post("/register", isAuthenticated, isAuthorized("Admin"), registerUser);
router.post("/login", loginLimiter, login);
router.get("/me", isAuthenticated, getUser);
router.post("/logout", isAuthenticated, logout);
router.post("/password/forgot", forgotPasswordLimiter, forgotPassword);
router.put("/password/reset/:token", passwordResetLimiter, resetPassword);
router.patch("/profile", isAuthenticated, updateProfile);
router.put("/password/change", isAuthenticated, changePassword);
router.delete("/deleteUser/:id", isAuthenticated, deleteUser);

module.exports = router;
