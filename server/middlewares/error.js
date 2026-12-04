class ErrorHandler extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;

        Error.captureStackTrace(this, this.constructor);
    }
}

const errorMiddleware = (err, req, res, next) => {
    err.message = err.message || "Internal Server Error";
    err.statusCode = err.statusCode || 500;
    if (err.statusCode >= 500) console.error(err.stack || err);

    if (err.code === 11000) {
        const message = `Duplicate ${Object.keys(err.keyValue)} entered`;
        err = new ErrorHandler(message, 400);
    }

    if (err.name === "JsonWebTokenError") {
        err = new ErrorHandler("JSON Web Token is invalid, try again", 400);
    }

    if (err.name === "TokenExpiredError") {
        err = new ErrorHandler("JSON Web Token has expired, try again", 401);
    }

    if (err.name === "CastError") {
        err = new ErrorHandler(`Resource not found. Invalid: ${err.path}`, 400);
    }

    const errorMessage = err.errors
        ? Object.values(err.errors)
              .map((value) => value.message)
              .join(", ")
        : err.message;

    return res.status(err.statusCode).json({
        success: false,
        message: err.statusCode >= 500 ? "An unexpected server error occurred" : errorMessage,
    });
};

module.exports = {
    ErrorHandler, errorMiddleware
};
