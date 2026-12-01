const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const configSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "config.js"),
  "utf8"
);

function loadConfig(options = {}) {
  const href = options.href || "http://localhost:8080/";
  const parsed = new URL(href);
  const windowStub = {
    location: {
      href,
      protocol: options.protocol || parsed.protocol,
      port: options.port === undefined ? parsed.port : options.port,
      host: parsed.host,
      origin: parsed.origin
    }
  };
  if (options.apiBase !== undefined) windowStub.PRABHASHA_API_BASE = options.apiBase;
  if (options.uploadsBase !== undefined) windowStub.PRABHASHA_UPLOADS_BASE = options.uploadsBase;

  const context = { window: windowStub, URL };
  vm.createContext(context);
  vm.runInContext(configSource, context, { filename: "config.js" });
  return context.window;
}

test("same-origin Docker deployment keeps upload URLs relative", () => {
  const config = loadConfig().PRABHASHA_CONFIG;
  assert.equal(config.apiBase, "/api/v1");
  assert.equal(config.uploadsBase, "");
  assert.equal(config.mediaUrl("/uploads/media/avatar.png"), "/uploads/media/avatar.png");
});

test("local dev server resolves upload URLs against the backend origin", () => {
  const config = loadConfig({ href: "http://localhost:5500/" }).PRABHASHA_CONFIG;
  assert.equal(config.apiBase, "http://localhost:5000/api/v1");
  assert.equal(config.uploadsBase, "http://localhost:5000");
  assert.equal(
    config.mediaUrl("/uploads/media/avatar.png"),
    "http://localhost:5000/uploads/media/avatar.png"
  );
});

test("separate static frontend and backend hosts resolve upload URLs to the API origin", () => {
  const config = loadConfig({
    href: "https://portfolio.example.test/",
    apiBase: "https://api.example.test/api/v1"
  }).PRABHASHA_CONFIG;
  assert.equal(config.uploadsBase, "https://api.example.test");
  assert.equal(
    config.mediaUrl("/uploads/media/avatar.png"),
    "https://api.example.test/uploads/media/avatar.png"
  );
});

test("explicit uploads base overrides the derived origin", () => {
  const config = loadConfig({
    href: "https://portfolio.example.test/",
    apiBase: "https://api.example.test/api/v1",
    uploadsBase: "https://cdn.example.test/media/"
  }).PRABHASHA_CONFIG;
  assert.equal(config.uploadsBase, "https://cdn.example.test/media");
  assert.equal(
    config.mediaUrl("/uploads/media/avatar.png"),
    "https://cdn.example.test/media/uploads/media/avatar.png"
  );
});

test("media URL resolver preserves external URLs and rejects unsafe values", () => {
  const mediaUrl = loadConfig().PRABHASHA_CONFIG.mediaUrl;
  assert.equal(mediaUrl("https://example.test/avatar.png"), "https://example.test/avatar.png");
  assert.equal(mediaUrl("uploads/media/avatar.png"), "/uploads/media/avatar.png");
  assert.equal(mediaUrl("//attacker.test/avatar.png"), "");
  assert.equal(mediaUrl("avatar.png"), "");
});

test("cache buster version only local uploaded media", () => {
  const cacheBustUrl = loadConfig().PRABHASHA_CONFIG.cacheBustUrl;
  assert.equal(
    cacheBustUrl("/uploads/media/avatar.png", "2026-11-19T06:50:26"),
    "/uploads/media/avatar.png?v=2026-11-19T06%3A50%3A26"
  );
  assert.equal(cacheBustUrl("/uploads/media/avatar.png", ""), "/uploads/media/avatar.png");
  assert.equal(
    cacheBustUrl("/uploads/media/avatar.png?download=1", "v2"),
    "/uploads/media/avatar.png?download=1"
  );
  assert.equal(
    cacheBustUrl("https://example.test/avatar.png", "v2"),
    "https://example.test/avatar.png"
  );
});
