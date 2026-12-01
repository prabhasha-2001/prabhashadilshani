const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const frontendRoot = path.join(__dirname, "..");
const adminSource = fs.readFileSync(path.join(frontendRoot, "assets", "js", "admin.js"), "utf8");
const adminCss = fs.readFileSync(path.join(frontendRoot, "assets", "css", "admin.css"), "utf8");
const adminHtml = fs.readFileSync(path.join(frontendRoot, "admin", "index.html"), "utf8");

test("certificate forms offer an add-new-category option", () => {
  assert.match(adminSource, /CERTIFICATE_CATEGORY_ADD_VALUE\s*=\s*"__add_new_category__"/);
  assert.match(adminSource, /name:\s*"category_id",\s*label:\s*"Category",\s*type:\s*"select",\s*optionsFrom:\s*"\/admin\/certificate-categories",\s*addNew:\s*true/);
  assert.match(adminSource, /\+ Add New Category/);
  assert.match(adminSource, /field\.addNew\s*\n?\s*\?\s*`<option value=/);
  assert.match(adminSource, /formOptions:\s*certificateFormOptions/);
  assert.match(adminSource, /selectCertificateCategory\(select,\s*category\)/);
});

test("new categories are validated and created through the admin API", () => {
  assert.match(adminSource, /function promptNewCertificateCategory\(existingOptions\)/);
  assert.match(adminSource, /title:\s*"Add new category"/);
  assert.match(adminSource, /submitLabel:\s*"Save category"/);
  assert.ok(adminSource.includes("input.value.trim().replace(/\\s+/g, \" \")"));
  assert.match(adminSource, /Enter a category name/);
  assert.match(adminSource, /A category with that name already exists/);
  assert.match(adminSource, /api\.post\("\/admin\/certificate-categories",\s*\{\s*name\s*\}\)/);
  assert.match(adminSource, /toast\("Category created",\s*"success"\)/);
  assert.match(adminSource, /onClose:\s*\(\)\s*=>\s*finish\(created\)/);
});

test("nested modals preserve the parent certificate form", () => {
  assert.match(adminSource, /const modalStack = \[\]/);
  assert.match(adminSource, /modalStack\.push\(\{/);
  assert.match(adminSource, /const frame = modalStack\.pop\(\) \|\| null/);
  assert.match(adminSource, /nodes:\s*Array\.from\(modalRoot\.childNodes\)/);
  assert.match(adminSource, /modalRoot\.append\(\.\.\.frame\.nodes\)/);
  assert.match(adminSource, /scrollTop:\s*activeBody \? activeBody\.scrollTop : null/);
  assert.match(adminSource, /body\.scrollTop = frame\.scrollTop/);
  assert.match(adminSource, /activeElement:\s*document\.activeElement/);
  assert.match(adminSource, /document\.contains\(frame\.activeElement\)/);
  assert.match(adminSource, /if \(modalRoot\.childNodes\.length\)/);
});

test("compact category modal matches the dark admin theme on all screens", () => {
  assert.match(adminCss, /\.modal\.compact\s*\{[^}]*width:\s*min\(420px,\s*95vw\)/);
  assert.match(adminCss, /@media \(max-width:\s*640px\)[\s\S]*?\.modal\.compact\s*\{[^}]*width:\s*100%/);
  assert.match(adminHtml, /admin\.js\?v=2026\d{4}[a-z]?/);
  assert.match(adminHtml, /admin\.css\?v=2026\d{4}[a-z]?/);
});
