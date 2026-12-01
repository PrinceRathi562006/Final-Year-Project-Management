const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Project = require("../models/project");

const validProject = () => new Project({
  student: new mongoose.Types.ObjectId(),
  title: "Capstone project",
  description: "A test project description",
});

test("project accepts milestone, contribution, activity and rubric entries", () => {
  const project = validProject();
  const userId = new mongoose.Types.ObjectId();
  project.milestones.push({ title: "Prototype", dueDate: new Date("2030-01-01"), createdBy: userId });
  project.contributions.push({ student: userId, description: "Built the prototype", hours: 4 });
  project.activity.push({ actor: userId, action: "Milestone added", details: "Prototype" });
  project.rubricScores.push({ criterion: "Clarity", score: 80, maxScore: 100, assessedBy: userId });
  assert.equal(project.validateSync(), undefined);
});

test("project rejects invalid milestone status and out of range rubric scores", () => {
  const project = validProject();
  const userId = new mongoose.Types.ObjectId();
  project.milestones.push({ title: "Prototype", dueDate: new Date(), createdBy: userId, status: "finished" });
  project.rubricScores.push({ criterion: "Clarity", score: 110, maxScore: 100, assessedBy: userId });
  const error = project.validateSync();
  assert.ok(error);
  assert.ok(error.errors["milestones.0.status"]);
  assert.ok(error.errors["rubricScores.0.score"]);
});
