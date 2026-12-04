const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const { upload, handleUploadError } = require("../middlewares/upload");

test("upload API rejects files larger than 5 MB", async () => {
  const app = express();
  app.post("/upload", upload.array("files"), (_req, res) => res.sendStatus(204), handleUploadError);
  const response = await request(app).post("/upload").attach("files", Buffer.alloc(5 * 1024 * 1024 + 1), "large.txt");
  assert.equal(response.status, 400);
  assert.match(response.body.message, /5MB/);
});
