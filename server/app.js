const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();
const cookieParser = require('cookie-parser');
const {errorMiddleware} = require('./middlewares/error');
const authRouter = require('./router/userRoute.js');
const adminRouter = require('./router/adminRoutes.js')
const studentRouter = require('./router/studentRoutes.js')
const teacherRouter = require('./router/teacherRoutes.js')
const notificationRouter = require('./router/notificationRoutes.js')
const workspaceRouter = require('./router/workspaceRoutes.js')

const app = express();
app.set("trust proxy", 1);

app.use(helmet());

const allowedOrigins = new Set([
    "http://localhost:5173",
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.replace(/\/$/, "")] : []),
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.replace(/\/$/, "")] : []),
]);

app.use((req, res, next) => {
    const origin = req.headers.origin?.replace(/\/$/, "");
    if (origin && !allowedOrigins.has(origin) && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        return res.status(403).json({ success: false, message: "Request origin is not allowed" });
    }
    next();
});

app.use(
    cors({
        origin: (origin, callback) => {
            // Requests without an Origin header (such as health checks) are allowed.
            if (!origin || allowedOrigins.has(origin.replace(/\/$/, ""))) {
                return callback(null, true);
            }
            return callback(new Error("Origin not allowed by CORS"));
        },
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        credentials: true
    })
);

app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => console.info(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - startedAt}ms`));
    next();
});

app.get("/health", (_req, res) => res.status(200).json({ success: true, status: "ok" }));

app.use(("/api/v1/auth"), authRouter);
app.use(("/api/v1/admin"), adminRouter);
app.use(("/api/v1/student"), studentRouter);
app.use(("/api/v1/teacher"), teacherRouter);
app.use(("/api/v1/notifications"), notificationRouter);
app.use('/api/v1/workspace', workspaceRouter);

// use in last
app.use(errorMiddleware);

module.exports = app;
