const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const frontendRoot = path.join(__dirname, "..");

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(full);
    return entry.name.endsWith(".html") ? [full] : [];
  });
}

function scriptSources(source) {
  return Array.from(source.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi), (match) => match[1]);
}

function baseName(source) {
  return source.split("?")[0].split("/").pop();
}

test("every page includes exactly one copy of each required script", () => {
  for (const file of htmlFiles(frontendRoot)) {
    const sources = scriptSources(fs.readFileSync(file, "utf8"));
    const names = sources.map(baseName);
    const relative = path.relative(frontendRoot, file).replace(/\\/g, "/");

    for (const required of ["config.js", "api.js", "ui.js"]) {
      assert.equal(
        names.filter((name) => name === required).length,
        1,
        `${relative} must include ${required} exactly once`
      );
    }

    const pageScript = relative.startsWith("admin/") ? "admin.js" : "pages.js";
    assert.equal(
      names.filter((name) => name === pageScript).length,
      1,
      `${relative} must include ${pageScript} exactly once`
    );
    assert.equal(
      names.includes(pageScript === "admin.js" ? "pages.js" : "admin.js"),
      false,
      `${relative} must not include both admin.js and pages.js`
    );
  }
});
