const { Readable } = require("stream");
const path = require("path");
const { getPrivateDownloadUrl } = require("../services/cloudStorageService");

const safeName = (file) => String(file.originalName || "project-file").replace(/[\r\n"\\]/g, "_");

const isSafeInlinePreview = (file) => {
  const extension = path.extname(file.originalName || "").toLowerCase();
  return [".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].includes(extension);
};

const streamCloudFile = async (res, file, disposition = "inline") => {
  if (disposition === "inline" && !isSafeInlinePreview(file)) disposition = "attachment";
  const extension = path.extname(file.originalName || "").replace(/^\./, "").toLowerCase();
  const storedUrl = file.cloudinaryDeliveryType === "authenticated"
    ? getPrivateDownloadUrl({ publicId: file.cloudinaryPublicId, resourceType: file.cloudinaryResourceType || "raw", format: extension })
    : file.fileUrl;
  const upstream = await fetch(storedUrl, { redirect: "follow" });
  if (!upstream.ok || !upstream.body) throw new Error("The stored project file is unavailable");
  res.status(200);
  const safeType = isSafeInlinePreview(file)
    ? ({ ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp" }[path.extname(file.originalName || "").toLowerCase()])
    : "application/octet-stream";
  res.set("Content-Type", safeType);
  res.set("Content-Disposition", `${disposition}; filename="${safeName(file)}"`);
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) res.set("Content-Length", contentLength);
  Readable.fromWeb(upstream.body).pipe(res);
};

module.exports = { safeName, streamCloudFile, isSafeInlinePreview };
