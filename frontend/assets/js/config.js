function resolveApiBase() {
  if (window.PRABHASHA_API_BASE) return String(window.PRABHASHA_API_BASE).replace(/\/$/, "");
  if (window.location.protocol === "file:") return "http://localhost:5000/api/v1";
  if (["5000", "5500", "8000", "3000", "5173"].includes(window.location.port)) {
    return window.location.port === "5000" ? "/api/v1" : "http://localhost:5000/api/v1";
  }
  return "/api/v1";
}

function resolveUploadsBase(apiBase) {
  if (window.PRABHASHA_UPLOADS_BASE) {
    return String(window.PRABHASHA_UPLOADS_BASE).replace(/\/+$/, "");
  }
  try {
    const apiOrigin = new URL(apiBase, window.location.href).origin;
    const pageOrigin = window.location.origin || `${window.location.protocol}//${window.location.host}`;
    return apiOrigin === pageOrigin ? "" : apiOrigin;
  } catch (_error) {
    return "";
  }
}

const apiBase = resolveApiBase();
const uploadsBase = resolveUploadsBase(apiBase);

function resolveMediaUrl(value) {
  if (typeof value !== "string") return "";
  let trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("//")) return "";
  if (/^uploads\//i.test(trimmed)) trimmed = `/${trimmed}`;
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  if (!trimmed.startsWith("/")) return "";
  return trimmed.startsWith("/uploads/") ? `${uploadsBase}${trimmed}` : trimmed;
}

function cacheBustUrl(value, version) {
  const url = resolveMediaUrl(value);
  if (!url || version === undefined || version === null || version === "") return url;
  if (!url.includes("/uploads/") || url.includes("?")) return url;
  return `${url}?v=${encodeURIComponent(String(version))}`;
}

window.PRABHASHA_CONFIG = {
  apiBase,
  uploadsBase,
  mediaUrl: resolveMediaUrl,
  cacheBustUrl,
  siteName: "Prabhashadilshani",
  ownerFallback: {
    full_name: "Muwagamage Tharushi Prabhasha Dilshani",
    professional_title: "AI/ML Engineer · Data Science Enthusiast · Python Developer",
    summary:
      "Final-year Information Technology undergraduate focused on AI/ML, data science and intelligent software development.",
    email: "mtprabhashadilshani2001@gmail.com",
    location: "Kaduwela, Sri Lanka",
    github_url: "https://github.com/prabhasha-2001",
    linkedin_url: "https://linkedin.com/in/prabhasha-dilshani-7258593a6"
  }
};

window.PRABHASHA_MEDIA_URL = resolveMediaUrl;
window.PRABHASHA_CACHE_BUST_URL = cacheBustUrl;
