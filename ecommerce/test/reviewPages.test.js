const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function loadPage(script, { search = "", responses = [], token = "test-token" } = {}) {
  const elements = {};
  function element() {
    return { textContent: "", value: "", className: "", disabled: false, children: [],
      appendChild(child) { this.children.push(child); },
      replaceChildren() { this.children = []; },
      addEventListener(event, handler) { this[event] = handler; },
      set innerHTML(value) { throw new Error("Review content must not use innerHTML"); },
    };
  }
  const document = {
    getElementById: (id) => elements[id] ||= element(),
    createElement: () => element(),
    addEventListener: (event, handler) => { document.ready = handler; },
  };
  const requests = [];
  const window = { location: { search, href: "" } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../public/review", script), "utf8"), {
    document, window, URLSearchParams,
    localStorage: { getItem: (key) => key === "token" ? token : "Test User" },
    fetch: async (url, options) => {
      requests.push({ url, options });
      const response = responses.shift();
      if (response instanceof Error) throw response;
      return { ok: response?.success !== false, json: async () => response };
    },
  });
  await document.ready();
  return { elements, requests, window };
}

test("listing displays text safely and only offers editing when allowed", async () => {
  const page = await loadPage("retrieve/all/script.js", { responses: [{ success: true, reviews: [
    { id: 42, productName: "Bottle", memberUsername: "Member", rating: 5, reviewText: "<img src=x onerror=alert(1)>", updatedAt: "2026-12-17", canEdit: true },
    { id: 43, productName: "Bottle", memberUsername: "Other", rating: 3, reviewText: "Okay", updatedAt: "2026-12-17", canEdit: false },
  ] }] });
  assert.equal(page.requests[0].url, "/api/review/retrieve/all");
  const cards = page.elements.reviewList.children;
  assert.equal(cards.length, 2);
  assert.ok(cards[0].children.some((child) => child.textContent === "<img src=x onerror=alert(1)>"));
  assert.ok(cards[0].children.some((child) => child.href === "/review/update?id=42"));
  assert.ok(!cards[1].children.some((child) => child.href));
});

test("listing passes the selected product filter and displays empty state", async () => {
  const page = await loadPage("retrieve/all/script.js", { search: "?productId=3", responses: [{ success: true, reviews: [] }] });
  assert.equal(page.requests[0].url, "/api/review/retrieve/all?productId=3");
  assert.match(page.elements.message.textContent, /No reviews/i);
});

test("listing displays server and connection errors", async () => {
  for (const response of [{ success: false, message: "Unable to load reviews" }, new Error("offline")]) {
    const page = await loadPage("retrieve/all/script.js", { responses: [response] });
    assert.match(page.elements.message.className, /error/);
  }
});

test("edit page prefills from backend and submits only rating and text", async () => {
  const page = await loadPage("update/script.js", { search: "?id=42", responses: [
    { success: true, review: { id: 42, productName: "Bottle", rating: 4, reviewText: "Original text" } },
    { success: true, message: "Review updated successfully." },
  ] });
  assert.equal(page.elements.rating.value, 4);
  assert.equal(page.elements.reviewText.value, "Original text");
  page.elements.rating.value = "5";
  page.elements.reviewText.value = "Changed text";
  await page.elements.reviewForm.submit({ preventDefault() {} });
  assert.equal(page.requests[1].url, "/api/review/update/42");
  assert.equal(page.requests[1].options.method, "PUT");
  assert.equal(page.requests[1].options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(page.requests[1].options.body), { rating: 5, reviewText: "Changed text" });
  assert.match(page.elements.message.className, /success/);
});

test("edit page blocks saving when the review cannot be loaded", async () => {
  for (const response of [{ success: false, message: "Review not found or you do not own it." }, new Error("offline")]) {
    const page = await loadPage("update/script.js", { search: "?id=43", responses: [response] });
    assert.equal(page.elements.submitBtn.disabled, true);
    assert.match(page.elements.message.className, /error/);
  }
});

test("edit validation failures preserve text and permit retry", async () => {
  const page = await loadPage("update/script.js", { search: "?id=42", responses: [
    { success: true, review: { productName: "Bottle", rating: 4, reviewText: "Original" } },
    { success: false, message: "Review text cannot be empty" },
  ] });
  page.elements.reviewText.value = " \t ";
  await page.elements.reviewForm.submit({ preventDefault() {} });
  assert.equal(page.elements.reviewText.value, " \t ");
  assert.equal(page.elements.submitBtn.disabled, false);
  assert.equal(page.elements.message.textContent, "Review text cannot be empty");
});

test("both review pages redirect to login without a token", async () => {
  for (const script of ["retrieve/all/script.js", "update/script.js"]) {
    const page = await loadPage(script, { token: null });
    assert.equal(page.window.location.href, "/auth/login");
    assert.equal(page.requests.length, 0);
  }
});
