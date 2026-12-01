const test = require("node:test");
const assert = require("node:assert/strict");
const { isAuthorized } = require("../middlewares/authMiddleware");

test("role middleware allows the configured role", () => {
  let called = false;
  isAuthorized("Admin")({ user: { role: "Admin" } }, {}, (error) => {
    assert.equal(error, undefined);
    called = true;
  });
  assert.equal(called, true);
});

test("role middleware denies other roles with 403", () => {
  let received;
  isAuthorized("Admin")({ user: { role: "Student" } }, {}, (error) => { received = error; });
  assert.equal(received?.statusCode, 403);
});
