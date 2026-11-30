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
const multer = require('multer');
const {isAuthenticated, isAuthorized} = require('../middlewares/authMiddleware.js');
const { rateLimit } = require('express-rate-limit');

const router = express.Router();
const authAttemptLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many attempts. Please try again in 15 minutes.' },
});

router.post("/register", isAuthenticated, isAuthorized("Admin"), registerUser);
router.post("/login", authAttemptLimiter, login);
router.get("/me", isAuthenticated, getUser);
router.post("/logout", isAuthenticated, logout);
router.post("/password/forgot", authAttemptLimiter, forgotPassword);
router.put("/password/reset/:token", resetPassword);
router.patch("/profile", isAuthenticated, updateProfile);
router.put("/password/change", isAuthenticated, changePassword);
router.delete("/deleteUser/:id", isAuthenticated, deleteUser);

module.exports = router;
