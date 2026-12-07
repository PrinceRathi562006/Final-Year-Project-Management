const multer = require("multer");
const path = require("path");

const allowedExtensions = new Set([
  ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".zip", ".rar", ".tar",
  ".jpg", ".jpeg", ".png", ".gif", ".txt",
  ".js", ".css", ".html", ".json",
]);

const fileFilter = (req, file, cb) => {
  const extension = path.extname(file.originalname || "").toLowerCase();
  if (!allowedExtensions.has(extension)) {
    return cb(new Error("Invalid file type. Upload PDF, Office documents, archives, images, or plain text files only."));
  }
  cb(null, true);
};

const hasSignature = (buffer, signature, offset = 0) =>
  buffer.length >= offset + signature.length && signature.every((byte, index) => buffer[offset + index] === byte);

const isZip = (buffer) =>
  hasSignature(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
  hasSignature(buffer, [0x50, 0x4b, 0x05, 0x06]) ||
  hasSignature(buffer, [0x50, 0x4b, 0x07, 0x08]);

const validateUploadedFileSignatures = (req, res, next) => {
  const files = req.files || [];
  for (const file of files) {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const data = file.buffer;
    let valid = false;
    switch (extension) {
      case ".pdf": valid = hasSignature(data, [0x25, 0x50, 0x44, 0x46, 0x2d]); break;
      case ".png": valid = hasSignature(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); break;
      case ".jpg":
      case ".jpeg": valid = hasSignature(data, [0xff, 0xd8, 0xff]); break;
      case ".gif": valid = hasSignature(data, [0x47, 0x49, 0x46, 0x38]); break;
      case ".doc":
      case ".ppt": valid = hasSignature(data, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); break;
      case ".docx":
      case ".pptx":
      case ".zip": valid = isZip(data); break;
      case ".rar": valid = hasSignature(data, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]); break;
      case ".tar": valid = data.length > 262 && data.toString("ascii", 257, 262) === "ustar"; break;
      case ".txt":
      case ".js":
      case ".css":
      case ".html":
      case ".json":
        // Plain text has no fixed magic value; reject binary data and invalid UTF-8 instead.
        valid = !data.includes(0) && !Buffer.from(data.toString("utf8"), "utf8").some((byte, index) => byte !== data[index]);
        break;
    }
    if (!valid) return res.status(400).json({ success: false, message: `File content does not match its ${extension || "declared"} type.` });
  }
  next();
};

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
});

const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ success: false, message: "File too large. Maximum size is 5MB" });
    if (err.code === "LIMIT_FILE_COUNT") return res.status(400).json({ success: false, message: "Too many files. Maximum 5 files allowed" });
  }
  if (err.message && err.message.toLowerCase().includes("invalid file")) {
    return res.status(400).json({ success: false, message: err.message });
  }
  next(err);
};

module.exports = { upload, handleUploadError, validateUploadedFileSignatures };
