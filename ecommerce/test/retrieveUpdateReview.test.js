const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");

test("retrieve and update review API", async (t) => {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "review-test-secret";
  const calls = [];
  let rows = [];
  let error;
  const dbPath = require.resolve("../config/database");
  const oldDb = require.cache[dbPath];
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (error) throw error;
      return { rows };
    },
  } };
  t.after(() => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
    if (oldDb) require.cache[dbPath] = oldDb;
    else delete require.cache[dbPath];
  });
  const app = express();
  app.use(express.json());
  app.use("/api/review", require("../routes/reviews"));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.on("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/review`;
  const token = jwt.sign({ id: 7, role: 2 }, process.env.JWT_SECRET);
  async function request(url, method = "GET", body, auth = token) {
    const res = await fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    return { status: res.status, body: res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
  }

  await t.test("all new endpoints require a valid token", async () => {
    for (const [url, method] of [["/retrieve/all", "GET"], ["/retrieve/42", "GET"], ["/update/42", "PUT"]]) {
      assert.equal((await request(url, method, undefined, "")).status, 401);
      assert.equal((await request(url, method, undefined, "forged")).status, 403);
    }
    assert.equal(calls.length, 0);
  });
  await t.test("My Reviews uses JWT identity and supports an empty result", async () => {
    rows = [];
    const result = await request("/retrieve/all?memberId=999");
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { success: true, reviews: [] });
    assert.deepEqual(calls.at(-1).params, [7, null]);
    assert.match(calls.at(-1).sql, /public\.get_reviews\(/);
  });
  await t.test("product reviews use a parameterized product filter", async () => {
    rows = [{ id: 42, productName: "Bottle", reviewText: "Useful", canEdit: false }];
    const result = await request("/retrieve/all?productId=3");
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.reviews, rows);
    assert.deepEqual(calls.at(-1).params, [7, 3]);
  });
  await t.test("edit loading queries only the member's own review", async () => {
    rows = [{ id: 42, rating: 4, reviewText: "Useful" }];
    assert.deepEqual((await request("/retrieve/42")).body.review, rows[0]);
    assert.deepEqual(calls.at(-1).params, [7, 42]);
    rows = [];
    assert.equal((await request("/retrieve/43")).status, 404);
  });
  await t.test("malformed IDs and JSON types cannot reach the database", async () => {
    const before = calls.length;
    for (const id of ["abc", "0", "-1", "1.5", "2147483648"]) {
      assert.equal((await request(`/retrieve/${id}`)).status, 400);
      assert.equal((await request(`/update/${id}`, "PUT", {})).status, 400);
      assert.equal((await request(`/retrieve/all?productId=${id}`)).status, 400);
    }
    for (const body of [{ rating: 1.5 }, { reviewText: {} }]) {
      assert.equal((await request("/update/42", "PUT", body)).status, 400);
    }
    assert.equal(calls.length, before);
  });
  await t.test("update ignores spoofed member and product IDs", async () => {
    rows = [{ reviewId: 42 }];
    const result = await request("/update/42", "PUT", {
      memberId: 999, productId: 999, rating: 5, reviewText: "Customer's revised review",
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.reviewId, 42);
    assert.deepEqual(calls.at(-1).params, [7, 42, 5, "Customer's revised review"]);
    assert.match(calls.at(-1).sql, /public\.update_review\(/);
    assert.ok(!calls.at(-1).sql.includes("Customer's"));
  });
  await t.test("SQL ownership failures and business validation return useful errors", async () => {
    error = { code: "P0002", message: "Review not found or you do not own it." };
    assert.equal((await request("/update/42", "PUT", { rating: 5, reviewText: "Text" })).status, 404);
    for (const body of [{ rating: 0, reviewText: "Text" }, { rating: 6, reviewText: "Text" }, { rating: 5, reviewText: " \t\n " }, {}]) {
      error = { code: "P0001", message: "Validation from PostgreSQL" };
      const result = await request("/update/42", "PUT", body);
      assert.equal(result.status, 400);
      assert.equal(result.body.message, error.message);
    }
    error = undefined;
  });
  await t.test("unexpected database failures do not expose details", async (t) => {
    t.mock.method(console, "error", () => {});
    error = { code: "42P01", message: "private detail" };
    for (const [url, method, body] of [["/retrieve/all", "GET"], ["/retrieve/42", "GET"], ["/update/42", "PUT", { rating: 5, reviewText: "Text" }]]) {
      const result = await request(url, method, body);
      assert.equal(result.status, 500);
      assert.ok(!result.body.message.includes("private detail"));
    }
  });
});
