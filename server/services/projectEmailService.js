const sendEmail = require("./emailService");
const User = require("../models/User");

const escapeHtml = (value) => String(value || "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

const sendProjectEmail = async (recipient, subject, message, linkPath = "/student") => {
  if (!recipient?.email) return;
  const preferences = await User.findById(recipient._id).select("notificationPreferences").lean();
  if (preferences?.notificationPreferences?.projectEmails === false) return;
  const frontend = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
  const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");
  const safeLink = `${frontend}${linkPath.startsWith("/") ? linkPath : `/${linkPath}`}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#292820"><p>Hello ${escapeHtml(recipient.name || "student")},</p><p>${safeMessage}</p><p><a href="${escapeHtml(safeLink)}" style="display:inline-block;padding:10px 16px;background:#344e41;color:#fff;text-decoration:none">Open your project workspace</a></p><p style="color:#756d60;font-size:12px">Project Hub · Student Fieldnotes</p></div>`;
  return sendEmail({ to: recipient.email, subject, message: html });
};

module.exports = { sendProjectEmail };
