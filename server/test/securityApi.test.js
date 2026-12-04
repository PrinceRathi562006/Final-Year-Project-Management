process.env.JWT_SECRET = "api-test-secret-with-enough-entropy";
process.env.MONGOMS_DOWNLOAD_DIR = require("node:path").join(__dirname, ".cache", "mongodb-binaries");
process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
const express = require("express");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const app = require("../app");
const User = require("../models/User");
const Project = require("../models/project");
const userServices = require("../services/userServices");
const { upload, handleUploadError } = require("../middlewares/upload");

let mongo;

test("workspace permissions, upload limits, and last-admin transaction", async (t) => {
  mongo = await MongoMemoryReplSet.create({ binary: { downloadDir: process.env.MONGOMS_DOWNLOAD_DIR }, replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  t.after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  const studentA = await User.create({ name: "Student A", email: "a@example.test", password: "password123", role: "Student", rollNo: "A1" });
  const studentB = await User.create({ name: "Student B", email: "b@example.test", password: "password123", role: "Student", rollNo: "B1" });
  const projectB = await Project.create({ student: studentB._id, teamMembers: [studentB._id], title: "B project", description: "Private project" });
  const cookieFor = (user) => `token=${user.generateToken()}`;

  await t.test("student A cannot open student B's workspace", async () => {
    const response = await request(app).get(`/api/v1/workspace/projects/${projectB._id}`).set("Cookie", cookieFor(studentA));
    assert.equal(response.status, 403);
  });

  await t.test("project members can create, assign and update a board task", async () => {
    const created = await request(app).post(`/api/v1/workspace/projects/${projectB._id}/tasks`).set("Cookie", cookieFor(studentB)).send({ title: "Write API tests", priority: "high", assignee: String(studentB._id), subtasks: ["Cover permissions"] });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.task.priority, "high");
    const taskId = created.body.data.task._id;
    const updated = await request(app).patch(`/api/v1/workspace/projects/${projectB._id}/tasks/${taskId}`).set("Cookie", cookieFor(studentB)).send({ status: "in_progress" });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.task.status, "in_progress");
    const comment = await request(app).post(`/api/v1/workspace/projects/${projectB._id}/tasks/${taskId}/comments`).set("Cookie", cookieFor(studentB)).send({ body: "Started this task" });
    assert.equal(comment.status, 201);
    assert.equal(comment.body.data.comments[0].body, "Started this task");
  });
  await t.test("students only receive peer reviews they submitted", async () => {
    projectB.peerReviews.push({ reviewer: studentB._id, reviewee: studentA._id, score: 4, comment: "private" });
    await projectB.save();
    const response = await request(app).get(`/api/v1/workspace/projects/${projectB._id}`).set("Cookie", cookieFor(studentB));
    assert.equal(response.status, 200);
    assert.equal(response.body.data.peerReviews.length, 1);
    assert.equal(String(response.body.data.peerReviews[0].reviewer._id), String(studentB._id));
  });

  await t.test("supervisors can approve contribution logs", async () => {
    const teacher = await User.create({ name: "Supervisor", email: "supervisor@example.test", password: "password123", role: "Teacher" });
    projectB.supervisor = teacher._id;
    projectB.contributions.push({ student: studentB._id, description: "Implemented API", hours: 3 });
    await projectB.save();
    const contribution = projectB.contributions[0];
    const response = await request(app).patch(`/api/v1/workspace/projects/${projectB._id}/contributions/${contribution._id}/approval`).set("Cookie", cookieFor(teacher)).send({ approved: true });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.contribution.approved, true);
    assert.equal(String(response.body.data.contribution.approvedBy._id), String(teacher._id));
  });
  await t.test("upload middleware rejects files above 5 MB with a message", async () => {
    const uploadApp = express();
    uploadApp.post("/upload", upload.array("files"), (_req, res) => res.sendStatus(204), handleUploadError);
    const response = await request(uploadApp).post("/upload").attach("files", Buffer.alloc(5 * 1024 * 1024 + 1), "large.txt");
    assert.equal(response.status, 400);
    assert.match(response.body.message, /5MB/);
  });

  await t.test("last admin cannot be deleted, but an admin can be deleted when another remains", async () => {
    const admin = await User.create({ name: "Admin A", email: "admin-a@example.test", password: "password123", role: "Admin" });
    await assert.rejects(userServices.deleteUser(admin._id), /last administrator/i);
    const secondAdmin = await User.create({ name: "Admin B", email: "admin-b@example.test", password: "password123", role: "Admin" });
    const deleted = await userServices.deleteUser(admin._id);
    assert.equal(String(deleted._id), String(admin._id));
    assert.ok(await User.exists({ _id: secondAdmin._id }));
  });
});
