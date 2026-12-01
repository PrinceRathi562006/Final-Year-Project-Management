require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");

async function main() {
  const { INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL, INITIAL_ADMIN_PASSWORD } = process.env;
  if (!INITIAL_ADMIN_NAME || !INITIAL_ADMIN_EMAIL || !INITIAL_ADMIN_PASSWORD) {
    throw new Error("Set INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL, and INITIAL_ADMIN_PASSWORD in server/.env before running this one-time command.");
  }
  if (INITIAL_ADMIN_PASSWORD.length < 12) throw new Error("INITIAL_ADMIN_PASSWORD must be at least 12 characters.");
  await connectDB();
  const email = INITIAL_ADMIN_EMAIL.trim().toLowerCase();
  if (await User.exists({ email })) throw new Error("An account already exists with that email address.");
  await User.create({ name: INITIAL_ADMIN_NAME.trim(), email, password: INITIAL_ADMIN_PASSWORD, role: "Admin" });
  console.info(`Initial administrator created for ${email}. Remove the bootstrap values from server/.env now.`);
}

main().catch((error) => {
  console.error(`Admin bootstrap failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState) await mongoose.disconnect();
});
