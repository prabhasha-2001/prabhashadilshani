const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const frontendRoot = path.join(__dirname, "..");
const adminSource = fs.readFileSync(path.join(frontendRoot, "assets", "js", "admin.js"), "utf8");
const adminCss = fs.readFileSync(path.join(frontendRoot, "assets", "css", "admin.css"), "utf8");
const adminHtml = fs.readFileSync(path.join(frontendRoot, "admin", "index.html"), "utf8");

test("admin projects use a drag handle and authenticated reorder endpoint", () => {
  assert.match(adminSource, /reorder:\s*\{\s*endpoint:\s*["']\/admin\/projects\/order["']/);
  assert.match(adminSource, /data-drag-handle/);
  assert.match(adminSource, /Drag rows to reorder/);
  assert.match(adminSource, /pointerdown/);
  assert.match(adminSource, /pointermove/);
  assert.match(adminSource, /pointerup/);
  assert.match(adminSource, /pointercancel/);
  assert.match(adminSource, /lostpointercapture/);
  assert.match(adminSource, /ordered_ids:\s*nextItems\.map/);
  assert.match(adminSource, /ArrowUp/);
  assert.match(adminSource, /ArrowDown/);
  assert.match(adminSource, /drop-before/);
  assert.match(adminSource, /drop-after/);
  assert.match(adminSource, /reorderSaving/);
  assert.match(adminSource, /Featured projects stay above other projects/);
});

test("admin project reorder styles show dragging and saving states", () => {
  assert.match(adminCss, /\.drag-handle\s*\{/);
  assert.match(adminCss, /\.data-table tbody tr\.is-dragging\s*\{/);
  assert.match(adminCss, /\.data-table tbody tr\.drop-before td\s*\{/);
  assert.match(adminCss, /\.data-table tbody tr\.drop-after td\s*\{/);
  assert.match(adminCss, /\.reorder-status\.is-saving::before\s*\{/);
  assert.match(adminCss, /@keyframes reorder-spin/);
  assert.match(adminCss, /prefers-reduced-motion:\s*reduce/);
});

test("admin reorder assets use the updated cache version", () => {
  assert.match(adminHtml, /admin\.js\?v=20261201b/);
  assert.match(adminHtml, /admin\.css\?v=20261201b/);
});
