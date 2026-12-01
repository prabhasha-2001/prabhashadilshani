const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const frontendRoot = path.join(__dirname, "..");
const jsRoot = path.join(frontendRoot, "assets", "js");
const cssRoot = path.join(frontendRoot, "assets", "css");
const adminSource = fs.readFileSync(path.join(jsRoot, "admin.js"), "utf8");
const pagesSource = fs.readFileSync(path.join(jsRoot, "pages.js"), "utf8");
const adminCss = fs.readFileSync(path.join(cssRoot, "admin.css"), "utf8");
const stylesCss = fs.readFileSync(path.join(cssRoot, "styles.css"), "utf8");

test("admin project form manages a per-project image gallery and video", () => {
  assert.doesNotMatch(adminSource, /name:\s*["']thumbnail_url["']\s*,\s*label:\s*["']Thumbnail URL["']/);
  assert.match(adminSource, /Image gallery/);
  assert.match(adminSource, /Project video/);
  assert.match(adminSource, /project-media-gallery/);
  assert.match(adminSource, /project-media-video/);
  assert.match(adminSource, /accept="\.jpg,\.jpeg,\.png,\.webp,image\/jpeg,image\/png,image\/webp"/);
  assert.match(adminSource, /accept="\.mp4,\.webm,video\/mp4,video\/webm"/);
  assert.match(adminSource, /\/admin\/projects\/\$\{projectId\}\/media\/images/);
  assert.match(adminSource, /\/admin\/projects\/\$\{projectId\}\/media\/video/);
  assert.match(adminSource, /\/admin\/projects\/\$\{state\.projectId\}\/media\/\$\{primaryButton\.dataset\.projectPrimary\}\/primary/);
  assert.match(adminSource, /api\.del\(`\/admin\/projects\/\$\{state\.projectId\}\/media\/\$\{removeButton\.dataset\.projectRemove\}`\)/);
  assert.match(adminSource, /api\.del\(`\/admin\/projects\/\$\{state\.projectId\}\/media\/\$\{removeButton\.dataset\.projectRemoveVideo\}`\)/);
  assert.match(adminSource, /PROJECT_MEDIA_IMAGE_MAX_BYTES\s*=\s*5\s*\*\s*1024\s*\*\s*1024/);
  assert.match(adminSource, /PROJECT_MEDIA_VIDEO_MAX_BYTES\s*=\s*50\s*\*\s*1024\s*\*\s*1024/);
  assert.match(adminSource, /formOptions:\s*projectMediaFormOptions/);
});

test("public project cards and detail render only project-scoped media", () => {
  assert.doesNotMatch(pagesSource, /function\s+projectMediaSource\s*\(/);
  assert.match(pagesSource, /function\s+projectMediaItems\s*\(/);
  assert.match(pagesSource, /function\s+projectCoverSource\s*\(/);
  assert.match(pagesSource, /function\s+projectGalleryHtml\s*\(/);
  assert.match(pagesSource, /function\s+projectVideoHtml\s*\(/);
  assert.match(pagesSource, /function\s+bindProjectMediaFallbacks\s*\(/);
  assert.match(pagesSource, /project\.media_items/);
  assert.match(pagesSource, /<video class="project-detail-video"/);
  assert.match(pagesSource, /\$\{projectMediaBlock\(project\)\}/);
  assert.match(pagesSource, /\$\{projectGalleryHtml\(project\)\}/);
  assert.match(pagesSource, /\$\{projectVideoHtml\(project\)\}/);
  assert.match(pagesSource, /bindProjectMediaFallbacks\(grid\)/);
  assert.match(pagesSource, /bindProjectMediaFallbacks\(root\)/);
});

test("responsive project media styles are present", () => {
  assert.match(adminCss, /\.project-media-gallery\s*\{/);
  assert.match(adminCss, /\.project-media-thumb\.is-primary\s*\{/);
  assert.match(adminCss, /\.project-media-video\s*\{/);
  assert.match(adminCss, /\.project-media-progress span\s*\{/);
  assert.match(stylesCss, /\.card-cover img, \.card-cover video\s*\{/);
  assert.match(stylesCss, /\.project-detail-media\s*\{/);
  assert.match(stylesCss, /\.project-video\s*\{/);
  assert.match(stylesCss, /\.gallery\s*\{/);
});

test("admin modals keep the header and footer fixed while only the body scrolls", () => {
  const modalBlock = adminCss.match(/\.modal\s*\{([\s\S]*?)\}/)?.[1] || "";
  const formBlock = adminCss.match(/#modal-form\s*\{([\s\S]*?)\}/)?.[1] || "";
  const bodyBlock = adminCss.match(/\.modal-body\s*\{([\s\S]*?)\}/)?.[1] || "";

  assert.match(adminCss, /\.modal-root\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(adminCss, /\.modal-root\.open\s*\{[^}]*display:\s*flex[^}]*align-items:\s*center[^}]*justify-content:\s*center/);
  assert.match(adminCss, /\.modal-backdrop\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(modalBlock, /display:\s*flex/);
  assert.match(modalBlock, /flex-direction:\s*column/);
  assert.match(modalBlock, /max-height:\s*90vh/);
  assert.match(modalBlock, /width:\s*720px/);
  assert.match(modalBlock, /max-width:\s*95vw/);
  assert.match(modalBlock, /overflow:\s*hidden/);
  assert.match(formBlock, /display:\s*flex/);
  assert.match(formBlock, /flex-direction:\s*column/);
  assert.match(formBlock, /flex:\s*1 1 auto/);
  assert.match(formBlock, /min-height:\s*0/);
  assert.match(bodyBlock, /flex:\s*1 1 auto/);
  assert.match(bodyBlock, /min-height:\s*0/);
  assert.match(bodyBlock, /min-width:\s*0/);
  assert.match(bodyBlock, /overflow-y:\s*auto/);
  assert.match(adminCss, /\.modal-head\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(adminCss, /\.modal-foot\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(adminCss, /\.modal-body::-webkit-scrollbar-thumb\s*\{/);
  assert.match(adminCss, /@media \(max-width:\s*640px\)[\s\S]*?\.modal,\s*\.modal\.wide\s*\{[^}]*width:\s*100%[^}]*max-width:\s*100vw[^}]*max-height:\s*95vh/);
  assert.match(adminSource, /previousBodyOverflow\s*=\s*document\.body\.style\.overflow/);
  assert.match(adminSource, /document\.body\.style\.overflow\s*=\s*"hidden"/);
  assert.match(adminSource, /document\.body\.style\.overflow\s*=\s*previousBodyOverflow/);
});

test("cache-busted project media assets are referenced by every page", () => {
  const adminHtml = fs.readFileSync(path.join(frontendRoot, "admin", "index.html"), "utf8");
  assert.match(adminHtml, /admin\.js\?v=2026\d{4}[a-z]?/);
  assert.match(adminHtml, /admin\.css\?v=2026\d{4}[a-z]?/);

  const publicPages = [
    "index.html",
    "about.html",
    "blog.html",
    "contact.html",
    "projects.html",
    "project.html",
    "research.html",
    "certificates.html"
  ];
  publicPages.forEach((page) => {
    const source = fs.readFileSync(path.join(frontendRoot, page), "utf8");
    assert.match(source, /pages\.js\?v=2026\d{4}[a-z]?/, page);
    assert.match(source, /styles\.css\?v=2026\d{4}[a-z]?/, page);
  });
});
