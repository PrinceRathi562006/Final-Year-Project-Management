const cloudinary = require("cloudinary").v2;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const isConfigured = () => Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

const uploadBuffer = (buffer, { folder, publicId, resourceType = "auto" }) => new Promise((resolve, reject) => {
  if (!isConfigured()) return reject(new Error("Project file storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."));
  const stream = cloudinary.uploader.upload_stream({ folder, public_id: publicId, resource_type: resourceType, overwrite: false, unique_filename: false }, (error, result) => {
    if (error) reject(error);
    else resolve(result);
  });
  stream.end(buffer);
});

const deleteCloudFile = async ({ publicId, resourceType = "raw" }) => {
  if (!publicId) return null;
  if (!isConfigured()) throw new Error("Cloudinary is not configured, so the stored file cannot be deleted.");
  return cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
};

module.exports = { uploadBuffer, deleteCloudFile, isConfigured };
