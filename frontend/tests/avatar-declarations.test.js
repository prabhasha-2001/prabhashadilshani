const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const jsRoot = path.join(__dirname, "..", "assets", "js");
const adminSource = fs.readFileSync(path.join(jsRoot, "admin.js"), "utf8");
const pagesSource = fs.readFileSync(path.join(jsRoot, "pages.js"), "utf8");

function count(source, pattern) {
  return (source.match(pattern) || []).length;
}

test("admin avatar helpers are declared exactly once", () => {
  assert.equal(count(adminSource, /function\s+safeAvatarUrl\s*\(/g), 1);
  assert.equal(count(adminSource, /function\s+showAvatarPreview\s*\(/g), 1);
  assert.equal(count(adminSource, /const\s+safeUrl\s*=/g), 1);
  assert.equal(
    count(adminSource, /showAvatarPreview\(data\.avatar_url,\s*file\.name,\s*data\.updated_at\)/g),
    1
  );
  assert.match(adminSource, /function\s+safeAvatarUrl\(value,\s*version\s*=\s*data\.updated_at\)/);
  assert.match(adminSource, /return\s+cacheBustUrl\(value,\s*version\)/);
  assert.match(adminSource, /function\s+showAvatarPreview\(url,\s*label,\s*version\)/);
});

test("public avatar helpers are declared exactly once", () => {
  assert.equal(count(pagesSource, /function\s+publicMediaUrl\s*\(/g), 1);
  assert.equal(count(pagesSource, /function\s+renderAvatar\s*\(/g), 1);
  assert.equal(count(pagesSource, /const\s+resolved\s*=\s*cacheBustUrl\(/g), 1);
});
