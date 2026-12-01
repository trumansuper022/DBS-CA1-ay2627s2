const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const express = require("express");
const jwt = require("jsonwebtoken");

// Replace only the database boundary: these tests never connect to PostgreSQL.
test("Create Review API uses the verified identity and handles database results", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "create-review-test-secret";
  const calls = [];
  let databaseError;
  const databasePath = require.resolve("../config/database");
  const previousDatabase = require.cache[databasePath];
  require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: {
      query: async (sql, params) => {
        calls.push({ sql, params });
        if (databaseError) throw databaseError;
        return { rows: [{ reviewId: 42 }] };
      },
    },
  };
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousDatabase) require.cache[databasePath] = previousDatabase;
    else delete require.cache[databasePath];
  });

  const app = express();
  app.use(express.json());
  app.use("/api/review", require("../routes/reviews"));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.on("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/review/create`;
  const token = jwt.sign({ id: 7, username: "test", role: 2 }, process.env.JWT_SECRET);
  const post = async (body, auth = token) => {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const body = { productId: 3, rating: 5, reviewText: "Customer's review" };

  await t.test("missing and forged tokens cannot reach the model", async () => {
    assert.equal((await post(body, "")).status, 401);
    assert.equal((await post(body, "forged-token")).status, 403);
    const expired = jwt.sign({ id: 7 }, process.env.JWT_SECRET, { expiresIn: -1 });
    assert.equal((await post(body, expired)).status, 403);
    assert.equal(calls.length, 0);
  });

  await t.test("body member IDs are ignored and SQL values are parameterized", async () => {
    const result = await post({ ...body, memberId: 999, member_id: 999 });
    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);
    assert.equal(result.body.reviewId, 42);
    assert.deepEqual(calls.at(-1).params, [7, 3, 5, "Customer's review"]);
    assert.match(calls.at(-1).sql, /public\.create_review\(/);
    assert.match(calls.at(-1).sql, /\$1.*\$2.*\$3.*\$4/);
    assert.ok(!calls.at(-1).sql.includes(body.reviewText));
  });

  await t.test("business failures from PostgreSQL are returned as validation errors", async () => {
    for (const message of [
      "Rating must be between 1 and 5",
      "Review text cannot be empty",
      "You can only review products from completed orders",
      "You have already reviewed this product",
    ]) {
      databaseError = { code: "P0001", message };
      const result = await post(body);
      assert.equal(result.status, 400);
      assert.deepEqual(result.body, { success: false, message });
    }
    databaseError = undefined;
  });

  await t.test("rating limits, missing fields and whitespace reach PostgreSQL for validation", async () => {
    databaseError = { code: "P0001", message: "Business validation failed" };
    for (const invalid of [
      { ...body, rating: 0 },
      { ...body, rating: 6 },
      { ...body, reviewText: " \t\n " },
      {},
    ]) {
      const before = calls.length;
      assert.equal((await post(invalid)).status, 400);
      assert.equal(calls.length, before + 1);
      assert.equal(calls.at(-1).params[0], 7);
    }
    databaseError = undefined;
  });

  await t.test("wrong JSON types are rejected without calling PostgreSQL", async () => {
    const before = calls.length;
    for (const invalid of [{ rating: 1.5 }, { productId: {} }, { reviewText: [] }]) {
      assert.equal((await post({ ...body, ...invalid })).status, 400);
    }
    assert.equal(calls.length, before);
  });

  await t.test("PostgreSQL integer overflow is a validation error", async () => {
    databaseError = { code: "22003", message: "integer out of range" };
    assert.equal((await post({ ...body, productId: 2147483648 })).status, 400);
  });

  await t.test("unexpected database details are hidden", async (t) => {
    t.mock.method(console, "error", () => {});
    databaseError = { code: "42P01", message: "private database detail" };
    const result = await post(body);
    assert.equal(result.status, 500);
    assert.equal(result.body.success, false);
    assert.ok(!result.body.message.includes("private database detail"));
  });
});

function loadForm({ token = "test-token", productId = "3", response, networkError } = {}) {
  const elements = {};
  for (const id of ["navUsername", "productName", "rating", "reviewText", "message", "submitBtn"]) {
    elements[id] = { value: "", textContent: "", className: "", disabled: false };
  }
  elements.rating.value = "5";
  elements.reviewText.value = "A useful bottle";
  let submit;
  elements.reviewForm = { addEventListener: (event, handler) => { submit = handler; } };
  const storage = { token, selectedProductId: productId, selectedProductName: "Test Bottle" };
  const requests = [];
  const window = { location: { href: "" } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../public/review/create/script.js"), "utf8"), {
    document: {
      addEventListener: (event, handler) => handler(),
      getElementById: (id) => elements[id],
    },
    localStorage: { getItem: (key) => storage[key] || null },
    window,
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (networkError) throw new Error("Offline");
      return { ok: response?.success !== false, json: async () => response || { success: true, message: "Review created successfully." } };
    },
  });
  return { elements, requests, window, submit };
}

test("review form sends only product, rating and text with its bearer token", async () => {
  const form = loadForm();
  assert.equal(typeof form.submit, "function");
  await form.submit({ preventDefault() {} });
  assert.equal(form.requests[0].url, "/api/review/create");
  assert.equal(form.requests[0].options.method, "POST");
  assert.equal(form.requests[0].options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(form.requests[0].options.body), {
    productId: 3, rating: 5, reviewText: "A useful bottle",
  });
  assert.match(form.elements.message.className, /success/);
});

test("review form shows server validation errors and permits retry", async () => {
  const form = loadForm({ response: { success: false, message: "You have already reviewed this product" } });
  assert.equal(typeof form.submit, "function");
  await form.submit({ preventDefault() {} });
  assert.equal(form.elements.message.textContent, "You have already reviewed this product");
  assert.match(form.elements.message.className, /error/);
  assert.equal(form.elements.submitBtn.disabled, false);
  assert.equal(form.elements.reviewText.value, "A useful bottle");
});

test("review form gives a connection error and permits retry", async () => {
  const form = loadForm({ networkError: true });
  assert.equal(typeof form.submit, "function");
  await form.submit({ preventDefault() {} });
  assert.match(form.elements.message.className, /error/);
  assert.equal(form.elements.submitBtn.disabled, false);
});

test("review form redirects without a token and requires a selected product", () => {
  assert.equal(loadForm({ token: null }).window.location.href, "/auth/login");
  const form = loadForm({ productId: null });
  assert.match(form.elements.message.className, /error/);
  assert.equal(form.elements.submitBtn.disabled, true);
});
