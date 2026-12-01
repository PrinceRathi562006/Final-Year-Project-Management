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

const app = express();
app.set("trust proxy", 1);

app.use(helmet());

const allowedOrigins = new Set([
    "http://localhost:5173",
    "https://final-year-project-management-gamma.vercel.app",
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.replace(/\/$/, "")] : []),
]);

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
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(("/api/v1/auth"), authRouter);
app.use(("/api/v1/admin"), adminRouter);
app.use(("/api/v1/student"), studentRouter);
app.use(("/api/v1/teacher"), teacherRouter);
app.use(("/api/v1/notifications"), notificationRouter);

// use in last
app.use(errorMiddleware);

module.exports = app;
