const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Project = require("../models/project");

const validProject = () => new Project({
  student: new mongoose.Types.ObjectId(),
  title: "Capstone project",
  description: "A test project description",
});

test("project accepts milestone, contribution, activity and rubric entries", async () => {
  const project = validProject();
  const userId = new mongoose.Types.ObjectId();
  project.milestones.push({ title: "Prototype", dueDate: new Date("2030-01-01"), createdBy: userId });
  project.contributions.push({ student: userId, description: "Built the prototype", hours: 4 });
  project.activity.push({ actor: userId, action: "Milestone added", details: "Prototype" });
  project.rubricScores.push({ criterion: "Clarity", score: 80, maxScore: 100, assessedBy: userId });
  project.tasks.push({ title: "Design database", createdBy: userId, assignee: userId, priority: "high", subtasks: [{ title: "List entities", createdBy: userId }], comments: [{ author: userId, body: "Reviewed the requirements" }], timeEntries: [{ user: userId, hours: 1.5 }] });
  await project.validate();
});

test("project accepts rubric scores above 100 when the criterion max is higher", async () => {
  const project = validProject();
  const userId = new mongoose.Types.ObjectId();
  project.milestones.push({ title: "Prototype", dueDate: new Date(), createdBy: userId, status: "finished" });
  project.rubricScores.push({ criterion: "Clarity", score: 150, maxScore: 200, assessedBy: userId });
  let error;
  try { await project.validate(); } catch (validationError) { error = validationError; }
  assert.ok(error);
  assert.ok(error.errors["milestones.0.status"]);
  assert.equal(error.errors["rubricScores.0.score"], undefined);
  project.milestones[0].status = "planned";
  await project.validate();
});
