const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const GroupCategory = require("../models/groupCategory");
const { ErrorHandler } = require("../middlewares/error");
const { isAuthorized } = require("../middlewares/authMiddleware");
const { resolveGroupCategory, migrateLegacyTeamCategories } = require("../controllers/teamController");

test("category trims names, normalizes case, and permits migration records without a user owner", async () => {
  const category = new GroupCategory({ name: "  B.Tech CSE 5th Sem section B student  " });
  await category.validate();
  assert.equal(category.name, "B.Tech CSE 5th Sem section B student");
  assert.equal(category.normalizedName, "b.tech cse 5th sem section b student");
  assert.equal(category.createdBy, null);
});

test("group category resolver accepts empty, valid and rejects invalid identifiers", async () => {
  assert.equal(await resolveGroupCategory(""), null);
  await assert.rejects(resolveGroupCategory("invalid"), (error) => error instanceof ErrorHandler && error.statusCode === 400);
  const validId = new mongoose.Types.ObjectId().toString();
  const original = GroupCategory.findById;
  GroupCategory.findById = (id) => ({ select: async () => ({ _id: id }) });
  try { assert.equal(String(await resolveGroupCategory(validId)), validId); }
  finally { GroupCategory.findById = original; }
});

test("legacy category migration converts strings, reuses categories, and clears empty values", async () => {
  const teams = [
    { _id: new mongoose.Types.ObjectId(), category: " B.Tech CSE " },
    { _id: new mongoose.Types.ObjectId(), category: "b.tech cse" },
    { _id: new mongoose.Types.ObjectId(), category: "   " },
  ];
  const updates = [];
  const teamsCollection = {
    find: () => ({ toArray: async () => teams }),
    updateOne: async (filter, update) => updates.push({ filter, update }),
  };
  const categories = [];
  const categoryModel = {
    findOne: async ({ normalizedName }) => categories.find((category) => category.normalizedName === normalizedName) || null,
    create: async (record) => { const category = { _id: new mongoose.Types.ObjectId(), ...record }; categories.push(category); return category; },
  };
  await migrateLegacyTeamCategories({ teamsCollection, categoryModel });
  assert.equal(categories.length, 1);
  assert.equal(categories[0].createdBy, undefined);
  assert.equal(updates.length, 3);
  assert.equal(updates[0].update.$set.category, updates[1].update.$set.category);
  assert.deepEqual(updates[2].update, { $unset: { category: 1 } });
});

test("category routes are restricted to administrators and teachers", () => {
  for (const allowedRole of ["Admin", "Teacher"]) {
    let called = false;
    isAuthorized(allowedRole)({ user: { role: allowedRole } }, {}, (error) => { assert.equal(error, undefined); called = true; });
    assert.equal(called, true);
  }
  let denied;
  isAuthorized("Admin", "Teacher")({ user: { role: "Student" } }, {}, (error) => { denied = error; });
  assert.equal(denied?.statusCode, 403);
});
