(function () {
  "use strict";

  const ui = window.nexusUI;
  const rawApi = window.nexusApi;

  class NavigationAbortError extends Error {
    constructor() {
      super("Navigation changed");
      this.name = "NavigationAbortError";
    }
  }

  let currentUser = null;
  let activeRoute = "dashboard";
  let navigationToken = 0;
  let navigationController = null;
  let activeCleanup = null;

  function isAbortError(error) {
    return error instanceof NavigationAbortError || error?.name === "AbortError" || error?.name === "NavigationAbortError";
  }

  function friendlyNetworkError(error) {
    if (error instanceof TypeError) {
      const networkError = new Error("Unable to reach the server. Check your connection and try again.");
      networkError.name = "NetworkError";
      return networkError;
    }
    return error;
  }

  function guardedGet(path, options = {}) {
    const token = navigationToken;
    const requestOptions = { ...options, auth: true };
    if (navigationController && !requestOptions.signal) requestOptions.signal = navigationController.signal;
    return rawApi.get(path, requestOptions).then(
      (result) => {
        if (token !== navigationToken) throw new NavigationAbortError();
        return result;
      },
      (error) => {
        if (token !== navigationToken || error?.name === "AbortError") throw new NavigationAbortError();
        throw friendlyNetworkError(error);
      }
    );
  }

  const api = {
    ...rawApi,
    get: guardedGet,
    post: (path, body, options) =>
      rawApi.post(path, body, { auth: true, ...options }).catch((error) => {
        throw friendlyNetworkError(error);
      }),
    put: (path, body, options) =>
      rawApi.put(path, body, { auth: true, ...options }).catch((error) => {
        throw friendlyNetworkError(error);
      }),
    del: (path, options) =>
      rawApi.del(path, { auth: true, ...options }).catch((error) => {
        throw friendlyNetworkError(error);
      })
  };
  const { $, $$, escapeHtml: esc, formatDate, initials, truncate, toast } = ui;

  const view = $("#view");
  const modalRoot = $("#modal-root");
  const CERTIFICATE_CATEGORY_ADD_VALUE = "__add_new_category__";
  const mediaUrl = window.PRABHASHA_CONFIG?.mediaUrl || ((value) => value || "");
  const cacheBustUrl = window.PRABHASHA_CONFIG?.cacheBustUrl || mediaUrl;
  const canWrite = () => currentUser && currentUser.role !== "viewer";
  const canAdmin = () => currentUser && currentUser.role === "admin";

  const NAV = [
    {
      group: "Overview",
      items: [{ key: "dashboard", label: "Dashboard" }]
    },
    {
      group: "Content",
      items: [
        { key: "profile", label: "Profile" },
        { key: "projects", label: "Projects" },
        { key: "research", label: "Research" },
        { key: "blog", label: "Blog" },
        { key: "education", label: "Education" },
        { key: "experience", label: "Experience" },
        { key: "skills", label: "Skills" },
        { key: "certificates", label: "Certificates" },
        { key: "testimonials", label: "Testimonials" },
        { key: "achievements", label: "Achievements" },
        { key: "platforms", label: "Lab Platforms" },
        { key: "labs", label: "Hands-on Labs" },
        { key: "taxonomy", label: "Categories & tags" }
      ]
    },
    {
      group: "Inbox",
      items: [
        { key: "messages", label: "Messages" },
        { key: "newsletter", label: "Newsletter" }
      ]
    },
    {
      group: "Intelligence",
      items: [
        { key: "ai", label: "AI studio" },
        { key: "knowledge", label: "Knowledge base" },
        { key: "conversations", label: "Conversations" }
      ]
    },
    {
      group: "Growth",
      items: [
        { key: "analytics", label: "Analytics" },
        { key: "github", label: "GitHub" }
      ]
    },
    {
      group: "Operations",
      items: [
        { key: "media", label: "Media library" },
        { key: "resumes", label: "Resumes" },
        { key: "users", label: "Users" },
        { key: "automation", label: "Automation" },
        { key: "activity", label: "Activity logs" },
        { key: "settings", label: "Settings" },
        { key: "backups", label: "Backups" }
      ]
    }
  ];

  const routeMeta = {};
  NAV.forEach((group) => group.items.forEach((item) => (routeMeta[item.key] = { ...item, group: group.group })));

  /* ---------------------------------------------------------------- utils */
  function assetUrl(url) {
    return mediaUrl(url);
  }

  function fmtDateShort(value) {
    return value ? formatDate(value) : "—";
  }

  function badge(value, tone) {
    return `<span class="badge ${tone ? `badge-${tone}` : ""}">${esc(value)}</span>`;
  }

  function statusTone(status) {
    return (
      {
        published: "success",
        approved: "success",
        indexed: "success",
        completed: "success",
        confirmed: "success",
        replied: "success",
        draft: "warning",
        pending: "warning",
        processing: "info",
        new: "info",
        read: "muted",
        archived: "muted",
        rejected: "danger",
        failed: "danger",
        unsubscribed: "danger"
      }[status] || "muted"
    );
  }

  function statusBadge(status) {
    return status ? badge(status, statusTone(status)) : "—";
  }

  function boolBadge(value, labels = ["Yes", "No"], tone = "info") {
    return value ? badge(labels[0], tone) : badge(labels[1], "muted");
  }

  function bytes(value) {
    const size = Number(value || 0);
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  function qs(params) {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") search.set(key, value);
    });
    const text = search.toString();
    return text ? `?${text}` : "";
  }

  function loadingRows(columns) {
    return `<tr><td colspan="${columns + 1}"><div class="empty"><strong>Loading…</strong>Fetching records.</div></td></tr>`;
  }

  function emptyRow(columns, message) {
    return `<tr><td colspan="${columns + 1}"><div class="empty"><strong>Nothing here yet</strong>${esc(message || "Create the first record to get started.")}</div></td></tr>`;
  }

  function errorRow(columns, message) {
    return `<tr><td colspan="${columns + 1}"><div class="empty"><strong>Could not load data</strong>${esc(message)}</div></td></tr>`;
  }

  function hideAll() {
    $("#login-view").hidden = true;
    $("#app-view").hidden = true;
  }

  function setPasswordVisibility(show) {
    const input = $("#login-password");
    const button = $("#password-toggle");
    input.type = show ? "text" : "password";
    button.setAttribute("aria-pressed", String(show));
    const label = show ? "Hide password" : "Show password";
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function showLogin() {
    hideAll();
    $("#login-view").hidden = false;
    $("#login-error").hidden = true;
    const form = $("#login-form");
    form.reset();
    setPasswordVisibility(false);
    $("#login-submit").disabled = false;
    form.querySelector("input[name='email']").focus();
  }

  async function showApp() {
    hideAll();
    $("#app-view").hidden = false;
    $("#user-name").textContent = currentUser.name || "Admin";
    $("#user-role").textContent = currentUser.role || "admin";
    $("#user-initials").textContent = initials(currentUser.name || "PD");
    renderNav();
    await navigate();
  }

  function renderNav() {
    const nav = $("#sidebar-nav");
    nav.innerHTML = NAV.map(
      (group) => `
        <div class="nav-group">
          <div class="nav-group-title">${esc(group.group)}</div>
          ${group.items
            .map(
              (item) =>
                `<a class="nav-link" href="#/${item.key}" data-route="${item.key}"><span class="nav-dot"></span>${esc(item.label)}</a>`
            )
            .join("")}
        </div>`
    ).join("");
  }

  function currentRouteKey() {
    const raw = (window.location.hash || "").replace(/^#\/?/, "").split("?")[0].split("/")[0];
    return routeMeta[raw] ? raw : "dashboard";
  }

  function navigate() {
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    closeModal();
    navigationToken += 1;
    const token = navigationToken;
    if (navigationController) navigationController.abort();
    navigationController = typeof AbortController === "function" ? new AbortController() : null;

    activeRoute = currentRouteKey();
    view.onclick = null;
    $$(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.route === activeRoute));
    const meta = routeMeta[activeRoute] || routeMeta.dashboard;
    $("#page-title").textContent = meta.label;
    $("#page-subtitle").textContent = meta.group;
    $("#sidebar").classList.remove("open");
    $("#sidebar-scrim").classList.remove("open");
    $("#refresh-view").disabled = true;
    view.setAttribute("aria-busy", "true");
    view.innerHTML = `<div class="view-loading"><div class="stat-grid">${ui.skeletonCards(3)}</div></div>`;

    const renderer = ROUTES[activeRoute] || ROUTES.dashboard;
    return Promise.resolve()
      .then(() => renderer())
      .catch((error) => {
        if (token !== navigationToken || isAbortError(error)) return;
        view.innerHTML = `<div class="empty"><strong>Something went wrong</strong>${esc(error.message || "Unable to render view")}</div>`;
      })
      .finally(() => {
        if (token !== navigationToken) return;
        view.setAttribute("aria-busy", "false");
        $("#refresh-view").disabled = false;
      });
  }

  /* ---------------------------------------------------------------- modal */
  const modalStack = [];
  let modalResolve = null;
  let modalCleanup = null;
  let previousBodyOverflow = null;

  function closeModal() {
    if (!modalRoot.classList.contains("open")) return;
    const frame = modalStack.pop() || null;
    modalRoot.replaceChildren();
    if (modalCleanup) {
      modalCleanup();
      modalCleanup = null;
    }
    if (modalResolve) {
      modalResolve(false);
      modalResolve = null;
    }
    if (frame) {
      modalRoot.append(...frame.nodes);
      modalCleanup = frame.cleanup;
      modalResolve = frame.resolve;
      const body = modalRoot.querySelector(".modal-body");
      if (body && frame.scrollTop !== null) body.scrollTop = frame.scrollTop;
      if (frame.activeElement && document.contains(frame.activeElement)) {
        frame.activeElement.focus();
      }
      return;
    }
    modalRoot.classList.remove("open");
    if (previousBodyOverflow !== null) {
      document.body.style.overflow = previousBodyOverflow;
      previousBodyOverflow = null;
    }
  }

  function openModal({
    title, body, submitLabel = "Save", wide = false, compact = false,
    onSubmit, hideSubmit = false, onClose
  }) {
    if (!modalRoot.classList.contains("open")) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    if (modalRoot.childNodes.length) {
      const activeBody = modalRoot.querySelector(".modal-body");
      modalStack.push({
        nodes: Array.from(modalRoot.childNodes),
        cleanup: modalCleanup,
        resolve: modalResolve,
        scrollTop: activeBody ? activeBody.scrollTop : null,
        activeElement: document.activeElement
      });
      modalRoot.replaceChildren();
      modalCleanup = null;
      modalResolve = null;
    }
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-close></div>
      <div class="modal ${wide ? "wide" : ""}${compact ? " compact" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head">
          <h2>${esc(title)}</h2>
          <button class="icon-btn" type="button" data-close aria-label="Close">✕</button>
        </div>
        <form id="modal-form" novalidate>
          <div class="modal-body">
            <div class="form-error" id="modal-error"></div>
            ${body}
          </div>
          <div class="modal-foot">
            <button class="btn btn-ghost btn-sm" type="button" data-close>Cancel</button>
            ${hideSubmit ? "" : `<button class="btn btn-primary btn-sm" type="submit">${esc(submitLabel)}</button>`}
          </div>
        </form>
      </div>`;
    modalRoot.classList.add("open");
    modalCleanup = typeof onClose === "function" ? onClose : null;
    const form = $("#modal-form");
    const errorBox = $("#modal-error");
    modalRoot.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", closeModal));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!onSubmit) return;
      const button = form.querySelector("button[type='submit']");
      errorBox.classList.remove("show");
      button.disabled = true;
      try {
        await onSubmit(form);
        closeModal();
      } catch (error) {
        errorBox.textContent = error.details ? `${error.message} ${JSON.stringify(error.details)}` : error.message || "Request failed";
        errorBox.classList.add("show");
      } finally {
        button.disabled = false;
      }
    });
    setTimeout(() => {
      const first = form.querySelector("input:not([type='checkbox']), textarea, select");
      if (first) first.focus();
    }, 60);
    return form;
  }

  function confirmAction(message, confirmLabel = "Delete") {
    return new Promise((resolve) => {
      modalResolve = resolve;
      openModal({
        title: "Confirm action",
        body: `<p class="muted">${esc(message)}</p>`,
        submitLabel: confirmLabel,
        onSubmit: async () => {
          modalResolve = null;
          resolve(true);
        }
      });
    });
  }

  /* ---------------------------------------------------------------- fields */
  function fieldHtml(field, value, index) {
    const id = `field-${index}-${field.name}`;
    const full = field.full ? " full" : "";
    if (field.type === "checkbox") {
      const checked = value === undefined ? !!field.default : !!value;
      return `<div class="form-field checkbox-row${full}">
        <input type="checkbox" id="${id}" name="${esc(field.name)}" ${checked ? "checked" : ""} />
        <label for="${id}">${esc(field.label)}</label>
      </div>`;
    }
    const current = value === undefined ? (field.default !== undefined ? field.default : "") : value;
    let control = "";
    if (field.type === "textarea" || field.type === "json") {
      const text = field.type === "json" ? (value === undefined || value === null || value === "" ? "" : JSON.stringify(value, null, 2)) : current || "";
      control = `<textarea id="${id}" name="${esc(field.name)}" class="${field.type === "json" ? "code" : ""}" rows="${field.rows || (field.type === "json" ? 6 : 3)}">${esc(text)}</textarea>`;
    } else if (field.type === "select") {
      const options = (field.options || [])
        .map(
          (option) =>
            `<option value="${esc(option.value)}" ${String(option.value) === String(current ?? "") ? "selected" : ""}>${esc(option.label)}</option>`
        )
        .join("");
      const addNew = field.addNew
        ? `<option value="${CERTIFICATE_CATEGORY_ADD_VALUE}">+ Add New Category</option>`
        : "";
      control = `<select id="${id}" name="${esc(field.name)}">${field.allowEmpty !== false ? `<option value="">—</option>` : ""}${options}${addNew}</select>`;
    } else if (field.type === "tags") {
      const text = Array.isArray(current) ? current.join(", ") : current || "";
      control = `<input type="text" id="${id}" name="${esc(field.name)}" value="${esc(text)}" placeholder="${esc(field.placeholder || "Comma-separated values")}" />`;
    } else {
      const inputType = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "password" ? "password" : field.type === "email" ? "email" : field.type === "url" ? "url" : "text";
      const attrs = [
        field.min !== undefined ? `min="${field.min}"` : "",
        field.max !== undefined ? `max="${field.max}"` : "",
        field.step !== undefined ? `step="${field.step}"` : ""
      ]
        .filter(Boolean)
        .join(" ");
      control = `<input type="${inputType}" id="${id}" name="${esc(field.name)}" value="${esc(current ?? "")}" placeholder="${esc(field.placeholder || "")}" ${attrs} />`;
    }
    return `<div class="form-field${full}">
      <label for="${id}">${esc(field.label)}</label>
      ${control}
      ${field.extra || ""}
      ${field.hint ? `<span class="hint">${esc(field.hint)}</span>` : ""}
    </div>`;
  }

  function fieldsHtml(fields, values) {
    return `<div class="field-grid">${fields.map((field, index) => fieldHtml(field, values[field.name], index)).join("")}</div>`;
  }

  function collectFields(fields, form) {
    const payload = {};
    fields.forEach((field) => {
      const el = form.elements[field.name];
      if (!el) return;
      if (field.type === "checkbox") {
        payload[field.name] = !!el.checked;
        return;
      }
      const raw = el.value;
      if (field.type === "tags") {
        payload[field.name] = raw.split(",").map((item) => item.trim()).filter(Boolean);
        return;
      }
      if (field.type === "json") {
        if (!raw.trim()) {
          payload[field.name] = [];
          return;
        }
        try {
          payload[field.name] = JSON.parse(raw);
        } catch (_error) {
          throw new Error(`${field.label} contains invalid JSON.`);
        }
        return;
      }
      if (field.type === "number") {
        if (raw !== "") payload[field.name] = Number(raw);
        return;
      }
      if (field.type === "date") {
        payload[field.name] = raw || null;
        return;
      }
      if (field.type === "select") {
        payload[field.name] = raw === "" ? null : raw;
        return;
      }
      if (raw !== "" || field.sendEmpty) payload[field.name] = raw;
    });
    return payload;
  }

  async function resolveFieldOptions(fields, values = {}) {
    const resolved = [];
    for (const field of fields) {
      const copy = { ...field };
      if (field.optionsFrom) {
        try {
          const result = await api.get(field.optionsFrom + "?per_page=100");
          const items = result.data || [];
          copy.options = items.map((item) => ({
            value: item.id,
            label: item.name || item.title || item.label
          }));
        } catch (_error) {
          copy.options = [];
        }
        const current = values[field.name];
        if (current !== undefined && current !== null && current !== "") {
          const exists = copy.options.some((option) => String(option.value) === String(current));
          if (!exists) {
            const related = values[field.name.replace(/_id$/, "")];
            const label = related?.name || related?.title || `Current (${current})`;
            copy.options.unshift({ value: current, label });
          }
        }
      }
      resolved.push(copy);
    }
    return resolved;
  }

  function certificateCategoryOptions(select) {
    return Array.from(select.options)
      .filter((option) => option.value && option.value !== CERTIFICATE_CATEGORY_ADD_VALUE)
      .map((option) => ({ value: option.value, label: option.textContent.trim() }));
  }

  function selectCertificateCategory(select, category) {
    const addOption = select.querySelector(`option[value="${CERTIFICATE_CATEGORY_ADD_VALUE}"]`);
    let option = Array.from(select.options).find(
      (entry) => entry.value && entry.value !== CERTIFICATE_CATEGORY_ADD_VALUE
        && String(entry.value) === String(category.id)
    );
    if (!option) {
      option = document.createElement("option");
      option.value = String(category.id);
      option.textContent = category.name;
      select.insertBefore(option, addOption || null);
    } else {
      option.textContent = category.name;
    }
    select.value = String(category.id);
  }

  function promptNewCertificateCategory(existingOptions) {
    return new Promise((resolve) => {
      let created = null;
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      openModal({
        title: "Add new category",
        compact: true,
        submitLabel: "Save category",
        body: `<div class="form-field">
          <label for="new-certificate-category-name">Category name</label>
          <input id="new-certificate-category-name" name="name" type="text" placeholder="e.g. Artificial Intelligence" autocomplete="off" maxlength="150" />
          <span class="hint">Saved to the admin panel and available to every certificate.</span>
        </div>`,
        onSubmit: async (formEl) => {
          const input = formEl.elements.name;
          const name = input.value.trim().replace(/\s+/g, " ");
          if (!name) {
            input.focus();
            throw new Error("Enter a category name.");
          }
          const duplicate = existingOptions.find(
            (option) => option.label.toLowerCase() === name.toLowerCase()
          );
          if (duplicate) {
            input.focus();
            throw new Error("A category with that name already exists.");
          }
          const result = await api.post("/admin/certificate-categories", { name });
          created = result.data || null;
          toast("Category created", "success");
        },
        onClose: () => finish(created)
      });
    });
  }

  function certificateImageFilename(item) {
    if (!item) return "";
    if (item.image_filename) return item.image_filename;
    const url = item.image_url || "";
    return url ? url.split("/").pop() : "";
  }

  function certificatePdfFilename(item) {
    if (!item) return "";
    if (item.file_filename) return item.file_filename;
    const url = item.file_url || "";
    return url ? url.split("/").pop() : "";
  }

  function certificateImageValidationError(file) {
    if (!file) return "Choose a file first.";
    if (!file.size) return "The selected file is empty.";
    const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
    const maxBytes = 5 * 1024 * 1024;
    const mimeTypes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
    if (!new Set(["jpg", "jpeg", "png", "webp"]).has(extension)) {
      return "Only JPG, JPEG, PNG and WebP images are allowed.";
    }
    if (file.size > maxBytes) return "Image must be 5 MB or smaller.";
    if (file.type && !mimeTypes.has(file.type)) return "The file MIME type does not match its extension.";
    return "";
  }

  function certificatePdfValidationError(file) {
    if (!file) return "Choose a file first.";
    if (!file.size) return "The selected file is empty.";
    const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
    const maxBytes = 10 * 1024 * 1024;
    if (extension !== "pdf") return "Only PDF files are allowed.";
    if (file.size > maxBytes) return "PDF must be 10 MB or smaller.";
    if (file.type && file.type !== "application/pdf" && file.type !== "application/x-pdf") {
      return "The file MIME type does not match its extension.";
    }
    return "";
  }

  function certificateUploadsExtraBody(item) {
    const imageUrl = item?.image_url || "";
    const pdfUrl = item?.file_url || "";
    const hasImage = Boolean(imageUrl);
    const hasPdf = Boolean(pdfUrl);
    const imageFilename = certificateImageFilename(item);
    const pdfFilename = certificatePdfFilename(item);
    const imageSrc = cacheBustUrl(imageUrl, item?.updated_at);
    return `<div class="form-field full certificate-uploads">
      <div class="certificate-upload-grid">
        <div class="certificate-upload image">
          <label class="certificate-upload-title">Certificate Image</label>
          <div class="certificate-upload-current" id="certificate-image-current">
            ${hasImage
              ? `<div class="certificate-image-preview">
                   <img src="${esc(imageSrc)}" alt="${esc(item?.title || "Certificate image")}" loading="lazy" />
                   <button class="certificate-image-remove" type="button" title="Remove image" aria-label="Remove image" ${canWrite() ? "" : "disabled"}>✕</button>
                 </div>
                 <span class="certificate-file-name">${esc(imageFilename)}</span>`
              : `<span class="project-media-empty">No certificate image uploaded yet.</span>`}
          </div>
          <div class="certificate-upload-row">
            <div class="certificate-dropzone" id="certificate-image-dropzone">
              <input type="file" id="certificate-image-file" class="certificate-file-input" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" aria-label="Choose certificate image" ${canWrite() ? "" : "disabled"} />
              <span class="certificate-dropzone-label">Drag and drop an image or <span class="certificate-browse">browse files</span></span>
            </div>
            <button class="btn btn-ghost btn-sm" type="button" id="certificate-image-choose" tabindex="-1" ${canWrite() ? "" : "disabled"}>Choose image</button>
          </div>
          <span class="certificate-selected-name" id="certificate-image-selected">No image selected</span>
          <button class="btn btn-primary btn-sm" type="button" id="certificate-image-upload" disabled>Upload image</button>
          ${hasImage && canWrite() ? `<button class="btn btn-ghost btn-sm danger" type="button" id="certificate-image-remove">Remove image</button>` : ""}
        </div>
        <div class="certificate-upload pdf">
          <label class="certificate-upload-title">Certificate PDF</label>
          <div class="certificate-upload-current" id="certificate-pdf-current">
            ${hasPdf ? `<span class="certificate-pdf-file"><span aria-hidden="true">PDF</span> ${esc(pdfFilename)}</span>` : `<span class="project-media-empty">No certificate PDF uploaded yet.</span>`}
          </div>
          <div class="certificate-upload-row">
            <div class="certificate-file-wrap">
              <input type="file" id="certificate-pdf-file" class="certificate-file-input" accept=".pdf,application/pdf" aria-label="Choose certificate PDF" ${canWrite() ? "" : "disabled"} />
              <button class="btn btn-ghost btn-sm" type="button" id="certificate-pdf-choose" tabindex="-1" ${canWrite() ? "" : "disabled"}>Choose PDF</button>
            </div>
            <span class="certificate-selected-name" id="certificate-pdf-selected">No PDF selected</span>
            <button class="btn btn-primary btn-sm" type="button" id="certificate-pdf-upload" disabled>Upload PDF</button>
            ${hasPdf && canWrite() ? `<button class="btn btn-ghost btn-sm danger" type="button" id="certificate-pdf-remove">Remove PDF</button>` : ""}
          </div>
        </div>
      </div>
      <div class="certificate-progress" id="certificate-progress" hidden aria-hidden="true"><span id="certificate-progress-bar"></span></div>
      <span class="certificate-upload-status" id="certificate-upload-status" role="status" aria-live="polite">Image: JPG, PNG or WebP · 5 MB · PDF: 10 MB</span>
    </div>`;
  }

  function certificateUploadsOnFormReady(form, item) {
    const state = {
      certificateId: item?.id || null,
      imageUrl: item?.image_url || "",
      imageFilename: certificateImageFilename(item),
      pdfUrl: item?.file_url || "",
      pdfFilename: certificatePdfFilename(item),
      pendingImage: null,
      pendingPdf: null
    };
    form._certificateUploads = state;
    const imageCurrent = form.querySelector("#certificate-image-current");
    const pdfCurrent = form.querySelector("#certificate-pdf-current");
    const imageDropzone = form.querySelector("#certificate-image-dropzone");
    const imageFileInput = form.querySelector("#certificate-image-file");
    const imageChoose = form.querySelector("#certificate-image-choose");
    const imageUpload = form.querySelector("#certificate-image-upload");
    const imageRemove = form.querySelector("#certificate-image-remove");
    const imageSelected = form.querySelector("#certificate-image-selected");
    const pdfFileInput = form.querySelector("#certificate-pdf-file");
    const pdfChoose = form.querySelector("#certificate-pdf-choose");
    const pdfUpload = form.querySelector("#certificate-pdf-upload");
    const pdfRemove = form.querySelector("#certificate-pdf-remove");
    const pdfSelected = form.querySelector("#certificate-pdf-selected");
    const progress = form.querySelector("#certificate-progress");
    const progressBar = form.querySelector("#certificate-progress-bar");
    const status = form.querySelector("#certificate-upload-status");

    function setStatus(message, tone) {
      status.textContent = message;
      status.className = `certificate-upload-status${tone ? ` ${tone}` : ""}`;
    }

    function setProgress(percent, visible = true) {
      progress.hidden = !visible;
      progress.setAttribute("aria-hidden", visible ? "false" : "true");
      progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }

    function paint() {
      imageCurrent.innerHTML = state.imageUrl
        ? `<div class="certificate-image-preview">
             <img src="${esc(cacheBustUrl(state.imageUrl, item?.updated_at))}" alt="${esc(item?.title || "Certificate image")}" loading="lazy" />
             <button class="certificate-image-remove" type="button" title="Remove image" aria-label="Remove image" ${canWrite() ? "" : "disabled"}>✕</button>
           </div>
           <span class="certificate-file-name">${esc(state.imageFilename || "Certificate image")}</span>`
        : `<span class="project-media-empty">No certificate image uploaded yet.</span>`;
      if (imageRemove) imageRemove.disabled = !state.imageUrl || !canWrite();
      pdfCurrent.innerHTML = state.pdfUrl
        ? `<span class="certificate-pdf-file"><span aria-hidden="true">PDF</span> ${esc(state.pdfFilename || "Certificate PDF")}</span>`
        : `<span class="project-media-empty">No certificate PDF uploaded yet.</span>`;
      if (pdfRemove) pdfRemove.disabled = !state.pdfUrl || !canWrite();
    }

    function clearPendingImage() {
      state.pendingImage = null;
      imageFileInput.value = "";
      imageSelected.textContent = "No image selected";
      imageUpload.disabled = true;
      setProgress(0, false);
    }

    function clearPendingPdf() {
      state.pendingPdf = null;
      pdfFileInput.value = "";
      pdfSelected.textContent = "No PDF selected";
      pdfUpload.disabled = true;
      setProgress(0, false);
    }

    state.uploadImage = async function uploadImage(certificateId = state.certificateId) {
      const file = state.pendingImage;
      if (!file) return;
      const error = certificateImageValidationError(file);
      if (error) {
        setStatus(error, "error");
        throw new Error(error);
      }
      if (!certificateId) throw new Error("Save the certificate before uploading an image.");
      imageUpload.disabled = true;
      if (imageRemove) imageRemove.disabled = true;
      setProgress(0);
      setStatus("Uploading certificate image… 0%", "");
      const formData = new FormData();
      formData.append("file", file);
      const result = await api.upload(`/admin/certificates/${certificateId}/image`, formData, {
        auth: true,
        onProgress: (percent) => {
          setProgress(percent);
          setStatus(`Uploading certificate image… ${percent}%`, "");
        }
      });
      clearPendingImage();
      const saved = result.data?.certificate || result.data;
      if (saved) {
        state.imageUrl = saved.image_url || "";
        state.imageFilename = certificateImageFilename(saved);
        state.certificateId = saved.id || state.certificateId;
      }
      paint();
      setStatus("Certificate image uploaded.", "success");
      setProgress(100);
      setTimeout(() => setProgress(0, false), 700);
    };

    state.uploadPdf = async function uploadPdf(certificateId = state.certificateId) {
      const file = state.pendingPdf;
      if (!file) return;
      const error = certificatePdfValidationError(file);
      if (error) {
        setStatus(error, "error");
        throw new Error(error);
      }
      if (!certificateId) throw new Error("Save the certificate before uploading a PDF.");
      pdfUpload.disabled = true;
      if (pdfRemove) pdfRemove.disabled = true;
      setProgress(0);
      setStatus("Uploading certificate PDF… 0%", "");
      const formData = new FormData();
      formData.append("file", file);
      const result = await api.upload(`/admin/certificates/${certificateId}/pdf`, formData, {
        auth: true,
        onProgress: (percent) => {
          setProgress(percent);
          setStatus(`Uploading certificate PDF… ${percent}%`, "");
        }
      });
      clearPendingPdf();
      const saved = result.data?.certificate || result.data;
      if (saved) {
        state.pdfUrl = saved.file_url || "";
        state.pdfFilename = certificatePdfFilename(saved);
        state.certificateId = saved.id || state.certificateId;
      }
      paint();
      setStatus("Certificate PDF uploaded.", "success");
      setProgress(100);
      setTimeout(() => setProgress(0, false), 700);
    };

    function handleImageFile(file) {
      setProgress(0, false);
      const error = certificateImageValidationError(file);
      if (error) {
        clearPendingImage();
        imageFileInput.setAttribute("aria-invalid", "true");
        setStatus(error, "error");
        return;
      }
      imageFileInput.removeAttribute("aria-invalid");
      state.pendingImage = file;
      imageSelected.textContent = `${file.name} · ${bytes(file.size)}`;
      imageUpload.disabled = !(state.certificateId && canWrite());
      setStatus(state.certificateId ? "Ready to upload image to this certificate." : "Ready to upload. Save the certificate to publish this image.", "");
    }

    function handlePdfFile(file) {
      setProgress(0, false);
      const error = certificatePdfValidationError(file);
      if (error) {
        clearPendingPdf();
        pdfFileInput.setAttribute("aria-invalid", "true");
        setStatus(error, "error");
        return;
      }
      pdfFileInput.removeAttribute("aria-invalid");
      state.pendingPdf = file;
      pdfSelected.textContent = `${file.name} · ${bytes(file.size)}`;
      pdfUpload.disabled = !(state.certificateId && canWrite());
      setStatus(state.certificateId ? "Ready to upload PDF to this certificate." : "Ready to upload. Save the certificate to publish this PDF.", "");
    }

    imageChoose.addEventListener("click", () => imageFileInput.click());
    imageFileInput.addEventListener("change", () => handleImageFile(imageFileInput.files[0]));

    imageUpload.addEventListener("click", async () => {
      try {
        await state.uploadImage();
      } catch (error) {
        setProgress(0, false);
        setStatus(error.message || "Image upload failed", "error");
        imageUpload.disabled = !state.pendingImage || !state.certificateId || !canWrite();
        if (imageRemove) imageRemove.disabled = !state.imageUrl || !canWrite();
      }
    });

    imageDropzone.addEventListener("click", () => {
      if (canWrite()) imageFileInput.click();
    });

    ["dragenter", "dragover"].forEach((eventName) => {
      imageDropzone.addEventListener(eventName, (event) => {
        if (!canWrite()) return;
        event.preventDefault();
        imageDropzone.classList.add("drag");
      });
    });
    ["dragleave", "drop"].forEach((eventName) => {
      imageDropzone.addEventListener(eventName, (event) => {
        imageDropzone.classList.remove("drag");
      });
    });
    imageDropzone.addEventListener("drop", (event) => {
      event.preventDefault();
      if (!canWrite()) return;
      const files = Array.from(event.dataTransfer.files || []).filter((file) => file.type.startsWith("image/"));
      if (files.length) handleImageFile(files[0]);
    });

    if (imageRemove) {
      imageRemove.addEventListener("click", async () => {
        if (!state.certificateId || !state.imageUrl) return;
        if (!(await confirmAction("Remove the uploaded certificate image?"))) return;
        imageRemove.disabled = true;
        setStatus("Removing image…", "");
        try {
          const result = await api.del(`/admin/certificates/${state.certificateId}/image`);
          const saved = result.data?.certificate || result.data;
          state.imageUrl = saved ? (saved.image_url || "") : "";
          state.imageFilename = certificateImageFilename(saved || {});
          paint();
          setStatus("Image removed.", "success");
        } catch (error) {
          paint();
          setStatus(error.message || "Could not remove image", "error");
        } finally {
          imageRemove.disabled = !state.imageUrl || !canWrite();
        }
      });
    }

    pdfChoose.addEventListener("click", () => pdfFileInput.click());
    pdfFileInput.addEventListener("change", () => handlePdfFile(pdfFileInput.files[0]));

    pdfUpload.addEventListener("click", async () => {
      try {
        await state.uploadPdf();
      } catch (error) {
        setProgress(0, false);
        setStatus(error.message || "PDF upload failed", "error");
        pdfUpload.disabled = !state.pendingPdf || !state.certificateId || !canWrite();
        if (pdfRemove) pdfRemove.disabled = !state.pdfUrl || !canWrite();
      }
    });

    if (pdfRemove) {
      pdfRemove.addEventListener("click", async () => {
        if (!state.certificateId || !state.pdfUrl) return;
        if (!(await confirmAction("Remove the uploaded certificate PDF?"))) return;
        pdfRemove.disabled = true;
        setStatus("Removing PDF…", "");
        try {
          const result = await api.del(`/admin/certificates/${state.certificateId}/pdf`);
          const saved = result.data?.certificate || result.data;
          state.pdfUrl = saved ? (saved.file_url || "") : "";
          state.pdfFilename = certificatePdfFilename(saved || {});
          paint();
          setStatus("PDF removed.", "success");
        } catch (error) {
          paint();
          setStatus(error.message || "Could not remove PDF", "error");
        } finally {
          pdfRemove.disabled = !state.pdfUrl || !canWrite();
        }
      });
    }

    paint();
    return () => {};
  }

  function certificateUploadsCollectExtra() {
    return {};
  }

  const certificateFormOptions = {
    extraBody: certificateUploadsExtraBody,
    onFormReady: (form, values) => {
      const cleanups = [];
      const select = form.elements.category_id;
      if (select && canWrite()) {
        let previousValue = select.value;
        let creating = false;
        const onChange = async () => {
          if (select.value !== CERTIFICATE_CATEGORY_ADD_VALUE) {
            previousValue = select.value;
            return;
          }
          if (creating) return;
          creating = true;
          select.value = previousValue;
          try {
            const category = await promptNewCertificateCategory(certificateCategoryOptions(select));
            if (category && category.id != null) {
              selectCertificateCategory(select, category);
              previousValue = select.value;
            }
          } finally {
            creating = false;
          }
        };
        select.addEventListener("change", onChange);
        cleanups.push(() => select.removeEventListener("change", onChange));
      }
      const uploadCleanup = certificateUploadsOnFormReady(form, values);
      if (typeof uploadCleanup === "function") cleanups.push(uploadCleanup);
      return cleanups.length ? () => cleanups.forEach((cleanup) => cleanup()) : null;
    },
    collectExtra: certificateUploadsCollectExtra,
    afterSave: async (saved, form) => {
      const state = form._certificateUploads;
      if (!state) return;
      const certificateId = saved?.id || state.certificateId;
      state.certificateId = certificateId;
      if (!certificateId) return;
      if (state.pendingImage) await state.uploadImage(certificateId);
      if (state.pendingPdf) await state.uploadPdf(certificateId);
    }
  };

  async function resourceForm({
    title, endpoint, fields, item, wide, after,
    extraBody, onFormReady, collectExtra, afterSave, onClose
  }) {
    const values = item || {};
    const resolved = await resolveFieldOptions(fields, values);
    const extra = typeof extraBody === "function" ? extraBody(values) : (extraBody || "");
    let formCleanup = null;
    const form = openModal({
      title,
      wide,
      body: `${fieldsHtml(resolved, values)}${extra}`,
      submitLabel: item ? "Save changes" : "Create",
      onClose: () => {
        if (formCleanup) formCleanup();
        if (onClose) onClose();
      },
      onSubmit: async (formEl) => {
        const payload = collectFields(resolved, formEl);
        if (collectExtra) Object.assign(payload, collectExtra(formEl));
        let saved = null;
        if (item && item.id) saved = await api.put(`${endpoint}/${item.id}`, payload);
        else saved = await api.post(endpoint, payload);
        if (afterSave) await afterSave(saved ? saved.data : null, formEl, { item, endpoint });
        toast(item ? "Changes saved" : "Created successfully", "success");
        if (after) after();
      }
    });
    const readyCleanup = onFormReady ? onFormReady(form, values) : null;
    formCleanup = typeof readyCleanup === "function" ? readyCleanup : null;
    return form;
  }

  /* ---------------------------------------------------------------- generic resource */
  function genericResource(config) {
    return async function render() {
      const state = { page: 1, q: "", filters: {} };
      const reorder = config.reorder || null;
      const draggable = Boolean(reorder && canWrite());
      const rowColumnCount = () => config.columns.length + (draggable ? 1 : 0);
      const filterHtml = (config.filters || [])
        .map(
          (filter) =>
            `<select class="select" data-filter="${esc(filter.key)}"><option value="">All ${esc(filter.label.toLowerCase())}</option>${(filter.options || [])
              .map((option) => `<option value="${esc(option.value)}">${esc(option.label)}</option>`)
              .join("")}</select>`
        )
        .join("");

      view.innerHTML = `
        <div class="view-head">
          <div><h1>${esc(config.title)}</h1><p>${esc(config.description || "")}</p></div>
          <div class="view-actions">
            ${draggable ? `<span class="reorder-status" id="reorder-status" role="status" aria-live="polite">Drag rows to reorder</span>` : ""}
            ${config.headerActions || ""}
            ${canWrite() ? `<button class="btn btn-primary btn-sm" type="button" id="new-record">+ New ${esc(config.singular)}</button>` : ""}
          </div>
        </div>
        <div class="panel">
          <div class="filter-bar">
            <div class="search-field">⌕ <input type="search" id="resource-search" placeholder="Search ${esc(config.title.toLowerCase())}…" /></div>
            ${filterHtml}
            <span class="result-count" id="resource-count"></span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr>${draggable ? '<th class="drag-column" aria-label="Reorder"></th>' : ""}${config.columns.map((column) => `<th>${esc(column.label)}</th>`).join("")}<th style="text-align:right">Actions</th></tr></thead>
              <tbody id="resource-body">${loadingRows(rowColumnCount())}</tbody>
            </table>
          </div>
          <div class="pagination" id="resource-pagination"></div>
        </div>`;

      const body = $("#resource-body");
      const count = $("#resource-count");
      const pagination = $("#resource-pagination");
      const reorderStatus = draggable ? $("#reorder-status") : null;
      let reorderSaving = false;
      let dragState = null;

      function setReorderStatus(message, tone = "") {
        if (!reorderStatus) return;
        reorderStatus.textContent = message;
        reorderStatus.classList.toggle("is-saving", tone === "saving");
        reorderStatus.classList.toggle("is-success", tone === "success");
        reorderStatus.classList.toggle("is-error", tone === "error");
      }

      function setReorderControlsDisabled(disabled) {
        body.querySelectorAll("[data-drag-handle]").forEach((handle) => {
          handle.disabled = disabled;
        });
      }

      function renderRows(items) {
        body._items = items;
        if (!items.length) {
          body.innerHTML = emptyRow(rowColumnCount(), config.emptyMessage);
          return;
        }
        body.innerHTML = items
          .map((item) => {
            const cells = config.columns
              .map((column) => {
                const value = column.render ? column.render(item) : esc(item[column.key] ?? "—");
                return `<td class="${column.className || ""}">${value}</td>`;
              })
              .join("");
            const dragCell = draggable
              ? `<td class="drag-cell"><button class="drag-handle" type="button" data-drag-handle aria-label="Drag ${esc(item.title || item.name || `#${item.id}`)} to reorder" title="Drag or use arrow keys to reorder">⋮⋮</button></td>`
              : "";
            return `<tr data-id="${item.id}" data-featured="${item.featured ? "true" : "false"}">${dragCell}${cells}<td><div class="row-actions">
              ${config.edit === false || !canWrite() ? "" : `<button type="button" data-action="edit" data-id="${item.id}">Edit</button>`}
              ${config.extraActions ? config.extraActions(item) : ""}
              ${config.delete === false || !canWrite() ? "" : `<button type="button" class="danger" data-action="delete" data-id="${item.id}">Delete</button>`}
            </div></td></tr>`;
          })
          .join("");
      }

      function sameOrder(left, right) {
        return left.length === right.length && left.every((item, index) => String(item.id) === String(right[index].id));
      }

      async function saveReorder(previousItems, nextItems) {
        if (!reorder || reorderSaving) return;
        reorderSaving = true;
        setReorderControlsDisabled(true);
        setReorderStatus("Saving order…", "saving");
        renderRows(nextItems);
        try {
          const result = await api.put(reorder.endpoint, {
            ordered_ids: nextItems.map((item) => Number(item.id))
          });
          const saved = Array.isArray(result?.data?.items) ? result.data.items : nextItems;
          renderRows(saved);
          setReorderStatus("Order saved", "success");
          toast(reorder.successMessage || `${config.title} order saved`, "success");
        } catch (error) {
          renderRows(previousItems);
          setReorderStatus("Order not saved", "error");
          toast(error.message || `Could not save ${config.title.toLowerCase()} order`, "error");
        } finally {
          reorderSaving = false;
          setReorderControlsDisabled(false);
          setTimeout(() => {
            if (!reorderSaving && !dragState) setReorderStatus("Drag rows to reorder");
          }, 1800);
        }
      }

      function moveByOffset(row, offset) {
        const items = body._items || [];
        const from = items.findIndex((item) => String(item.id) === row.dataset.id);
        const to = from + offset;
        if (from < 0 || to < 0 || to >= items.length || reorderSaving) return;
        if (items[from].featured !== items[to].featured) {
          setReorderStatus("Featured projects stay above other projects", "error");
          return;
        }
        const nextItems = items.slice();
        const [moved] = nextItems.splice(from, 1);
        nextItems.splice(to, 0, moved);
        if (!sameOrder(items, nextItems)) saveReorder(items, nextItems);
      }

      function clearDragVisuals() {
        body.classList.remove("is-reordering");
        body.querySelectorAll("tr[data-id]").forEach((row) => {
          row.classList.remove("is-dragging", "drop-before", "drop-after");
          row.style.transform = "";
        });
      }

      function finishPointerDrag(event, commit) {
        if (!dragState || event.pointerId !== dragState.pointerId) return;
        const current = dragState;
        dragState = null;
        try {
          current.handle.releasePointerCapture(current.pointerId);
        } catch (_error) {
          /* pointer capture may already be released */
        }
        clearDragVisuals();
        const nextItems = current.finalItems || current.items;
        if (!commit || !current.moved || sameOrder(current.items, nextItems)) {
          renderRows(current.items);
          setReorderStatus("Drag rows to reorder");
          return;
        }
        saveReorder(current.items, nextItems);
      }

      function startPointerDrag(event) {
        const handle = event.target.closest("[data-drag-handle]");
        if (!handle || reorderSaving || dragState || event.button !== 0) return;
        const row = handle.closest("tr[data-id]");
        if (!row) return;
        const items = body._items || [];
        const from = items.findIndex((item) => String(item.id) === row.dataset.id);
        if (from < 0) return;
        event.preventDefault();
        try {
          handle.setPointerCapture(event.pointerId);
        } catch (_error) {
          /* pointer capture is a browser enhancement */
        }
        const baseRects = new Map();
        body.querySelectorAll("tr[data-id]").forEach((tableRow) => {
          baseRects.set(tableRow.dataset.id, tableRow.getBoundingClientRect());
        });
        dragState = {
          pointerId: event.pointerId,
          handle,
          row,
          items,
          from,
          startY: event.clientY,
          startScrollY: window.scrollY,
          rowHeight: row.getBoundingClientRect().height || 52,
          moved: false,
          finalItems: items,
          baseRects,
          indexById: new Map(items.map((item, index) => [String(item.id), index]))
        };
        row.classList.add("is-dragging");
        body.classList.add("is-reordering");
        setReorderStatus("Drag to reorder");
      }

      function movePointerDrag(event) {
        if (!dragState || event.pointerId !== dragState.pointerId) return;
        event.preventDefault();
        const deltaY = event.clientY - dragState.startY;
        if (Math.abs(deltaY) > 3) dragState.moved = true;
        dragState.row.style.transform = `translateY(${deltaY}px)`;

        const scrollDelta = window.scrollY - dragState.startScrollY;
        const rows = Array.from(body.querySelectorAll("tr[data-id]")).filter((row) => row !== dragState.row);
        const sameFeatured = rows.filter((row) => row.dataset.featured === dragState.row.dataset.featured);
        let target = sameFeatured.length;
        for (let index = 0; index < sameFeatured.length; index += 1) {
          const rect = dragState.baseRects.get(sameFeatured[index].dataset.id);
          if (rect && event.clientY < rect.top - scrollDelta + rect.height / 2) {
            target = index;
            break;
          }
        }

        body.querySelectorAll("tr[data-id]").forEach((row) => {
          row.classList.remove("drop-before", "drop-after");
        });

        if (sameFeatured.length) {
          const insertionRow = target < sameFeatured.length ? sameFeatured[target] : sameFeatured[sameFeatured.length - 1];
          insertionRow.classList.add(target < sameFeatured.length ? "drop-before" : "drop-after");
        }

        const others = dragState.items.filter((_item, index) => index !== dragState.from);
        let insertAt = dragState.from;
        if (sameFeatured.length) {
          const anchor = target < sameFeatured.length ? sameFeatured[target] : sameFeatured[sameFeatured.length - 1];
          const anchorIndex = others.findIndex((item) => String(item.id) === anchor.dataset.id);
          insertAt = target < sameFeatured.length ? anchorIndex : anchorIndex + 1;
        }
        if (insertAt < 0) insertAt = dragState.from;

        const finalItems = others.slice();
        finalItems.splice(insertAt, 0, dragState.items[dragState.from]);
        const finalIndexById = new Map(finalItems.map((item, index) => [String(item.id), index]));
        body.querySelectorAll("tr[data-id]").forEach((row) => {
          if (row === dragState.row) return;
          const finalIndex = finalIndexById.get(row.dataset.id);
          const currentIndex = dragState.indexById.get(row.dataset.id);
          if (finalIndex === undefined || currentIndex === undefined) return;
          const shift = (finalIndex - currentIndex) * dragState.rowHeight;
          row.style.transform = shift ? `translateY(${shift}px)` : "";
        });
        dragState.finalItems = finalItems;
      }

      async function load() {
        body.innerHTML = loadingRows(rowColumnCount());
        try {
          const query = { page: state.page, per_page: config.perPage || 20, q: state.q, ...state.filters };
          if (config.query) Object.assign(query, config.query());
          const result = await api.get(config.endpoint + qs(query));
          const items = result.data || [];
          const meta = result.meta || {};
          count.textContent = `${meta.total ?? items.length} records`;
          renderRows(items);
          pagination.innerHTML = meta.pages
            ? `<span>Page ${meta.page} of ${meta.pages} · ${meta.total} total</span>
               <div class="pagination-actions">
                 <button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page - 1}" ${meta.has_prev ? "" : "disabled"}>Previous</button>
                 <button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page + 1}" ${meta.has_next ? "" : "disabled"}>Next</button>
               </div>`
            : "";
        } catch (error) {
          body.innerHTML = errorRow(rowColumnCount(), error.message || "Request failed");
          body._items = [];
          count.textContent = "";
          pagination.innerHTML = "";
        }
      }

      if (draggable) {
        body.addEventListener("pointerdown", startPointerDrag);
        body.addEventListener("pointermove", movePointerDrag);
        body.addEventListener("pointerup", (event) => finishPointerDrag(event, true));
        body.addEventListener("pointercancel", (event) => finishPointerDrag(event, false));
        body.addEventListener("lostpointercapture", (event) => finishPointerDrag(event, false));
        body.addEventListener("keydown", (event) => {
          const handle = event.target.closest("[data-drag-handle]");
          if (!handle || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          moveByOffset(handle.closest("tr[data-id]"), event.key === "ArrowUp" ? -1 : 1);
        });
      }

      $("#new-record")?.addEventListener("click", () =>
        resourceForm({ title: `New ${config.singular}`, endpoint: config.endpoint, fields: config.fields, wide: config.wide, after: load, ...(config.formOptions || {}) })
      );

      let timer = null;
      activeCleanup = () => clearTimeout(timer);
      $("#resource-search").addEventListener("input", (event) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.q = event.target.value.trim();
          state.page = 1;
          load();
        }, 280);
      });
      $$("[data-filter]").forEach((select) =>
        select.addEventListener("change", () => {
          state.filters[select.dataset.filter] = select.value;
          state.page = 1;
          load();
        })
      );
      pagination.addEventListener("click", (event) => {
        const button = event.target.closest("[data-page]");
        if (!button || button.disabled) return;
        state.page = Number(button.dataset.page);
        load();
      });
      body.addEventListener("click", async (event) => {
        const action = event.target.closest("[data-action]");
        if (!action) return;
        const item = (body._items || []).find((entry) => String(entry.id) === action.dataset.id);
        if (action.dataset.action === "edit" && item) {
          let detail = item;
          try {
            const result = await api.get(`${config.endpoint}/${item.id}`);
            if (result.data) detail = { ...item, ...result.data };
          } catch (_error) {
            detail = item;
          }
          if (config.prepareItem) detail = { ...detail, ...config.prepareItem(detail) };
          resourceForm({ title: `Edit ${config.singular}`, endpoint: config.endpoint, fields: config.fields, item: detail, wide: config.wide, after: load, ...(config.formOptions || {}) });
        } else if (action.dataset.action === "delete" && item) {
          const label = item.title || item.name || item.label || `#${item.id}`;
          if (await confirmAction(`Delete “${label}”? This action cannot be undone from the dashboard.`)) {
            try {
              await api.del(`${config.endpoint}/${item.id}`);
              toast("Record deleted", "success");
              load();
            } catch (error) {
              toast(error.message || "Delete failed", "error");
            }
          }
        } else if (config.onAction) {
          config.onAction(action, item, load);
        }
      });

      load();
    };
  }

  /* ---------------------------------------------------------------- fields configs */
  const STATUS_OPTIONS = [
    { value: "draft", label: "Draft" },
    { value: "published", label: "Published" },
    { value: "archived", label: "Archived" }
  ];

  const projectFields = [
    { name: "title", label: "Title", full: true },
    { name: "short_description", label: "Short description", full: true, rows: 2 },
    { name: "status", label: "Status", type: "select", options: STATUS_OPTIONS, allowEmpty: false },
    { name: "project_type", label: "Project type", placeholder: "AI/ML, Data Science, Web…" },
    { name: "category_id", label: "Category", type: "select", optionsFrom: "/admin/project-categories" },
    { name: "display_order", label: "Display order", type: "number", min: 0 },
    { name: "featured", label: "Featured project", type: "checkbox" },
    { name: "github_url", label: "GitHub URL", type: "url" },
    { name: "live_url", label: "Live URL", type: "url" },
    { name: "docs_url", label: "Docs URL", type: "url" },
    { name: "technologies", label: "Technologies", type: "tags", full: true, placeholder: "Python, Flask, Power BI" },
    { name: "description", label: "Description", type: "textarea", full: true, rows: 4 },
    { name: "problem_statement", label: "Problem statement", type: "textarea", full: true, rows: 3 },
    { name: "solution", label: "Solution", type: "textarea", full: true, rows: 3 },
    { name: "architecture", label: "Architecture", type: "textarea", full: true, rows: 3 },
    { name: "implementation", label: "Implementation", type: "textarea", full: true, rows: 3 },
    { name: "challenges", label: "Challenges", type: "textarea", full: true, rows: 3 },
    { name: "future_improvements", label: "Future improvements", type: "textarea", full: true, rows: 3 },
    { name: "dataset_info", label: "Dataset information", type: "textarea", full: true, rows: 3 },
    { name: "metrics", label: "Metrics (JSON array)", type: "json", full: true, hint: '[{"name":"Accuracy","value":"94.2","unit":"%"}]' },
    { name: "images", label: "Legacy gallery images (JSON array)", type: "json", full: true, hint: 'Optional. Primary media is uploaded above. [{"url":"/uploads/media/example.png","caption":"Dashboard"}]' }
  ];

  const PROJECT_MEDIA_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
  const PROJECT_MEDIA_VIDEO_EXTENSIONS = new Set(["mp4", "webm"]);
  const PROJECT_MEDIA_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
  const PROJECT_MEDIA_VIDEO_MIME_TYPES = new Set(["video/mp4", "video/webm"]);
  const PROJECT_MEDIA_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
  const PROJECT_MEDIA_VIDEO_MAX_BYTES = 50 * 1024 * 1024;

  function projectMediaExtension(file) {
    const name = file?.name || "";
    return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  }

  function projectMediaValidationError(file, expectedType) {
    if (!file) return "Choose a file first.";
    if (!file.size) return "The selected file is empty.";
    const extension = projectMediaExtension(file);
    const extensions = expectedType === "video" ? PROJECT_MEDIA_VIDEO_EXTENSIONS : PROJECT_MEDIA_IMAGE_EXTENSIONS;
    const mimeTypes = expectedType === "video" ? PROJECT_MEDIA_VIDEO_MIME_TYPES : PROJECT_MEDIA_IMAGE_MIME_TYPES;
    const maxBytes = expectedType === "video" ? PROJECT_MEDIA_VIDEO_MAX_BYTES : PROJECT_MEDIA_IMAGE_MAX_BYTES;
    if (!extensions.has(extension)) {
      return expectedType === "video" ? "Only MP4 and WebM videos are allowed." : "Only JPG, PNG and WebP images are allowed.";
    }
    if (file.size > maxBytes) return `${expectedType === "video" ? "Video" : "Image"} must be ${maxBytes / (1024 * 1024)} MB or smaller.`;
    if (file.type && !mimeTypes.has(file.type)) return "The file MIME type does not match its extension.";
    return "";
  }

  function projectMediaItems(item) {
    const raw = Array.isArray(item?.media_items) ? item.media_items : [];
    return raw.map((entry) => ({
      id: entry.id,
      url: entry.url || "",
      type: entry.media_type || (/\.(mp4|webm)$/i.test(String(entry.url || "")) ? "video" : "image"),
      filename: entry.filename || "Media",
      isPrimary: Boolean(entry.is_primary)
    }));
  }

  const LAB_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
  const LAB_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
  const LAB_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

  function labImageValidationError(file) {
    if (!file) return "Choose a file first.";
    if (!file.size) return "The selected file is empty.";
    const extension = projectMediaExtension(file);
    if (!LAB_IMAGE_EXTENSIONS.has(extension)) return "Only JPG, PNG and WebP images are allowed.";
    if (file.size > LAB_IMAGE_MAX_BYTES) return `Image must be ${LAB_IMAGE_MAX_BYTES / (1024 * 1024)} MB or smaller.`;
    if (file.type && !LAB_IMAGE_MIME_TYPES.has(file.type)) return "The file MIME type does not match its extension.";
    return "";
  }

  function labImagesItems(item) {
    const raw = Array.isArray(item?.images) ? item.images : [];
    return raw.map((entry) => ({
      id: entry.id,
      url: entry.url || "",
      filename: entry.filename || "Lab image",
      isPrimary: Boolean(entry.is_primary),
      display_order: entry.display_order ?? 0
    }));
  }

  function labImagesGalleryHtml(items, version, title) {
    const images = items.filter((entry) => Boolean(entry.url));
    if (!images.length) return `<span class="project-media-empty">No images uploaded for this lab yet.</span>`;
    return images
      .map((entry) => {
        const src = cacheBustUrl(entry.url, version);
        return `<div class="lab-image-thumb${entry.isPrimary ? " is-primary" : ""}" style="order:${entry.display_order ?? 0}">
          <img src="${esc(src)}" alt="${esc(entry.filename || title || "Lab image")}" loading="lazy" />
          <span class="lab-image-thumb-label">${entry.isPrimary ? "Cover" : "Gallery"}</span>
          <div class="lab-image-thumb-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-lab-image-primary="${esc(entry.id)}" ${entry.isPrimary || !canWrite() ? "disabled" : ""}>${entry.isPrimary ? "Cover" : "Set cover"}</button>
            <button class="btn btn-ghost btn-sm danger" type="button" data-lab-image-remove="${esc(entry.id)}" ${canWrite() ? "" : "disabled"}>Remove</button>
          </div>
        </div>`;
      })
      .join("");
  }

  function projectMediaGalleryHtml(items, version, title) {
    const images = items.filter((entry) => entry.type === "image");
    if (!images.length) return `<span class="project-media-empty">No images uploaded for this project yet.</span>`;
    return images
      .map((entry) => {
        const src = cacheBustUrl(entry.url, version);
        return `<div class="project-media-thumb${entry.isPrimary ? " is-primary" : ""}">
          <img src="${esc(src)}" alt="${esc(entry.filename || title || "Project image")}" loading="lazy" />
          <span class="project-media-thumb-label">${entry.isPrimary ? "Cover image" : "Gallery image"}</span>
          <div class="project-media-thumb-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-project-primary="${esc(entry.id)}" ${entry.isPrimary || !canWrite() ? "disabled" : ""}>${entry.isPrimary ? "Cover" : "Set cover"}</button>
            <button class="btn btn-ghost btn-sm danger" type="button" data-project-remove="${esc(entry.id)}" ${canWrite() ? "" : "disabled"}>Remove</button>
          </div>
        </div>`;
      })
      .join("");
  }

  function projectMediaVideoHtml(items, version, title) {
    const video = items.find((entry) => entry.type === "video");
    if (!video) return `<span class="project-media-empty">No video uploaded for this project yet.</span>`;
    const src = cacheBustUrl(video.url, version);
    return `<div class="project-media-video">
      <video src="${esc(src)}" controls muted playsinline preload="metadata" aria-label="${esc(title || "Project video")}"></video>
      <div class="project-media-video-foot">
        <span>${esc(video.filename)}</span>
        <button class="btn btn-ghost btn-sm danger" type="button" data-project-remove-video="${esc(video.id)}" ${canWrite() ? "" : "disabled"}>Remove video</button>
      </div>
    </div>`;
  }

  function projectMediaExtraBody(item) {
    const items = projectMediaItems(item);
    const version = item?.updated_at || "";
    return `<div class="form-field full project-media">
      <label class="project-media-title">Image gallery</label>
      <div class="project-media-gallery" id="project-media-gallery">${projectMediaGalleryHtml(items, version, item?.title)}</div>
      <div class="project-media-upload-row">
        <div class="project-media-file-wrap">
          <input type="file" id="project-media-images" class="project-media-file" multiple accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" aria-label="Choose project images" ${canWrite() ? "" : "disabled"} />
          <button class="btn btn-ghost btn-sm" type="button" id="project-media-images-choose" tabindex="-1" ${canWrite() ? "" : "disabled"}>Choose images</button>
        </div>
        <span class="project-media-selected" id="project-media-images-selected">No images selected</span>
        <button class="btn btn-primary btn-sm" type="button" id="project-media-images-upload" disabled>Upload images</button>
      </div>
      <div class="project-media-progress" id="project-media-images-progress" hidden aria-hidden="true"><span id="project-media-images-progress-bar"></span></div>
      <span class="project-media-status" id="project-media-images-status" role="status" aria-live="polite">JPG, PNG or WebP · 5 MB per image</span>
      <label class="project-media-title">Project video</label>
      <div class="project-media-video-wrap" id="project-media-video">${projectMediaVideoHtml(items, version, item?.title)}</div>
      <div class="project-media-upload-row">
        <div class="project-media-file-wrap">
          <input type="file" id="project-media-video-file" class="project-media-file" accept=".mp4,.webm,video/mp4,video/webm" aria-label="Choose project video" ${canWrite() ? "" : "disabled"} />
          <button class="btn btn-ghost btn-sm" type="button" id="project-media-video-choose" tabindex="-1" ${canWrite() ? "" : "disabled"}>Choose video</button>
        </div>
        <span class="project-media-selected" id="project-media-video-selected">No video selected</span>
        <button class="btn btn-primary btn-sm" type="button" id="project-media-video-upload" disabled>Upload video</button>
      </div>
      <div class="project-media-progress" id="project-media-video-progress" hidden aria-hidden="true"><span id="project-media-video-progress-bar"></span></div>
      <span class="project-media-status" id="project-media-video-status" role="status" aria-live="polite">Optional MP4 or WebM · maximum 50 MB</span>
    </div>`;
  }

  function projectMediaOnFormReady(form, item) {
    const state = {
      projectId: item?.id || null,
      version: item?.updated_at || "",
      items: projectMediaItems(item),
      pendingImages: [],
      pendingVideo: null
    };
    form._projectMedia = state;
    const gallery = form.querySelector("#project-media-gallery");
    const videoWrap = form.querySelector("#project-media-video");
    const imageInput = form.querySelector("#project-media-images");
    const imageChoose = form.querySelector("#project-media-images-choose");
    const imageUpload = form.querySelector("#project-media-images-upload");
    const imageSelected = form.querySelector("#project-media-images-selected");
    const imageStatus = form.querySelector("#project-media-images-status");
    const imageProgress = form.querySelector("#project-media-images-progress");
    const imageProgressBar = form.querySelector("#project-media-images-progress-bar");
    const videoInput = form.querySelector("#project-media-video-file");
    const videoChoose = form.querySelector("#project-media-video-choose");
    const videoUpload = form.querySelector("#project-media-video-upload");
    const videoSelected = form.querySelector("#project-media-video-selected");
    const videoStatus = form.querySelector("#project-media-video-status");
    const videoProgress = form.querySelector("#project-media-video-progress");
    const videoProgressBar = form.querySelector("#project-media-video-progress-bar");

    function setStatus(element, message, tone) {
      element.textContent = message;
      element.className = `project-media-status${tone ? ` ${tone}` : ""}`;
    }

    function setProgress(progress, bar, percent, visible = true) {
      progress.hidden = !visible;
      progress.setAttribute("aria-hidden", visible ? "false" : "true");
      bar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }

    function paint() {
      gallery.innerHTML = projectMediaGalleryHtml(state.items, state.version, item?.title);
      videoWrap.innerHTML = projectMediaVideoHtml(state.items, state.version, item?.title);
    }

    function applyProjectResponse(data) {
      const project = data?.project || data;
      if (project && Array.isArray(project.media_items)) {
        state.items = projectMediaItems(project);
        state.version = project.updated_at || state.version;
      }
      paint();
    }

    function clearPendingImages() {
      state.pendingImages = [];
      imageInput.value = "";
      imageSelected.textContent = "No images selected";
      imageUpload.disabled = true;
    }

    function clearPendingVideo() {
      state.pendingVideo = null;
      videoInput.value = "";
      videoSelected.textContent = "No video selected";
      videoUpload.disabled = true;
    }

    state.uploadImages = async function uploadImages(projectId = state.projectId) {
      const files = state.pendingImages.slice();
      if (!files.length) return;
      const error = files.map((file) => projectMediaValidationError(file, "image")).find(Boolean);
      if (error) {
        setStatus(imageStatus, error, "error");
        throw new Error(error);
      }
      if (!projectId) throw new Error("Save the project before uploading images.");
      imageUpload.disabled = true;
      setProgress(imageProgress, imageProgressBar, 0);
      setStatus(imageStatus, `Uploading ${files.length} image${files.length === 1 ? "" : "s"}… 0%`, "");
      const formData = new FormData();
      files.forEach((file) => formData.append("files", file));
      const result = await api.upload(`/admin/projects/${projectId}/media/images`, formData, {
        auth: true,
        onProgress: (percent) => {
          setProgress(imageProgress, imageProgressBar, percent);
          setStatus(imageStatus, `Uploading ${files.length} image${files.length === 1 ? "" : "s"}… ${percent}%`, "");
        }
      });
      clearPendingImages();
      applyProjectResponse(result.data);
      setStatus(imageStatus, `Uploaded ${files.length} image${files.length === 1 ? "" : "s"} to this project.`, "success");
      setProgress(imageProgress, imageProgressBar, 100);
      setTimeout(() => setProgress(imageProgress, imageProgressBar, 0, false), 700);
    };

    state.uploadVideo = async function uploadVideo(projectId = state.projectId) {
      const file = state.pendingVideo;
      if (!file) return;
      const error = projectMediaValidationError(file, "video");
      if (error) {
        setStatus(videoStatus, error, "error");
        throw new Error(error);
      }
      if (!projectId) throw new Error("Save the project before uploading a video.");
      videoUpload.disabled = true;
      setProgress(videoProgress, videoProgressBar, 0);
      setStatus(videoStatus, "Uploading video… 0%", "");
      const formData = new FormData();
      formData.append("file", file);
      const result = await api.upload(`/admin/projects/${projectId}/media/video`, formData, {
        auth: true,
        onProgress: (percent) => {
          setProgress(videoProgress, videoProgressBar, percent);
          setStatus(videoStatus, `Uploading video… ${percent}%`, "");
        }
      });
      clearPendingVideo();
      applyProjectResponse(result.data);
      setStatus(videoStatus, "Video uploaded to this project.", "success");
      setProgress(videoProgress, videoProgressBar, 100);
      setTimeout(() => setProgress(videoProgress, videoProgressBar, 0, false), 700);
    };

    imageChoose.addEventListener("click", () => imageInput.click());

    imageInput.addEventListener("change", () => {
      const files = Array.from(imageInput.files || []);
      setProgress(imageProgress, imageProgressBar, 0, false);
      const error = files.map((file) => projectMediaValidationError(file, "image")).find(Boolean);
      if (error) {
        state.pendingImages = [];
        imageInput.value = "";
        imageSelected.textContent = "No images selected";
        imageUpload.disabled = true;
        imageInput.setAttribute("aria-invalid", "true");
        setStatus(imageStatus, error, "error");
        return;
      }
      imageInput.removeAttribute("aria-invalid");
      state.pendingImages = files;
      imageSelected.textContent = files.length ? files.map((file) => file.name).join(", ") : "No images selected";
      if (files.length && state.projectId && canWrite()) {
        imageUpload.disabled = false;
        setStatus(imageStatus, "Ready to upload images to this project.", "");
      } else {
        imageUpload.disabled = true;
        setStatus(imageStatus, files.length ? "Ready to upload. Save the project to publish these images." : "JPG, PNG or WebP · 5 MB per image", "");
      }
    });

    imageUpload.addEventListener("click", async () => {
      try {
        await state.uploadImages();
      } catch (error) {
        setProgress(imageProgress, imageProgressBar, 0, false);
        setStatus(imageStatus, error.message || "Image upload failed", "error");
      }
    });

    gallery.addEventListener("click", async (event) => {
      const primaryButton = event.target.closest("[data-project-primary]");
      if (primaryButton) {
        if (!state.projectId) return;
        primaryButton.disabled = true;
        setStatus(imageStatus, "Updating cover image…", "");
        try {
          const result = await api.put(`/admin/projects/${state.projectId}/media/${primaryButton.dataset.projectPrimary}/primary`, {});
          applyProjectResponse(result.data);
          setStatus(imageStatus, "Cover image updated for this project.", "success");
        } catch (error) {
          paint();
          setStatus(imageStatus, error.message || "Could not update cover image", "error");
        }
        return;
      }
      const removeButton = event.target.closest("[data-project-remove]");
      if (removeButton) {
        if (!state.projectId) return;
        removeButton.disabled = true;
        setStatus(imageStatus, "Removing image…", "");
        try {
          const result = await api.del(`/admin/projects/${state.projectId}/media/${removeButton.dataset.projectRemove}`);
          applyProjectResponse(result.data);
          setStatus(imageStatus, "Image removed from this project.", "success");
        } catch (error) {
          paint();
          setStatus(imageStatus, error.message || "Could not remove image", "error");
        }
      }
    });

    videoChoose.addEventListener("click", () => videoInput.click());

    videoInput.addEventListener("change", () => {
      const file = videoInput.files[0];
      setProgress(videoProgress, videoProgressBar, 0, false);
      const error = projectMediaValidationError(file, "video");
      if (error) {
        state.pendingVideo = null;
        videoInput.value = "";
        videoSelected.textContent = "No video selected";
        videoUpload.disabled = true;
        videoInput.setAttribute("aria-invalid", "true");
        setStatus(videoStatus, error, "error");
        return;
      }
      videoInput.removeAttribute("aria-invalid");
      state.pendingVideo = file;
      videoSelected.textContent = `${file.name} · ${bytes(file.size)}`;
      if (state.projectId && canWrite()) {
        videoUpload.disabled = false;
        setStatus(videoStatus, "Ready to upload video to this project.", "");
      } else {
        videoUpload.disabled = true;
        setStatus(videoStatus, "Ready to upload. Save the project to publish this video.", "");
      }
    });

    videoUpload.addEventListener("click", async () => {
      try {
        await state.uploadVideo();
      } catch (error) {
        setProgress(videoProgress, videoProgressBar, 0, false);
        setStatus(videoStatus, error.message || "Video upload failed", "error");
      }
    });

    videoWrap.addEventListener("click", async (event) => {
      const removeButton = event.target.closest("[data-project-remove-video]");
      if (!removeButton || !state.projectId) return;
      removeButton.disabled = true;
      setStatus(videoStatus, "Removing video…", "");
      try {
        const result = await api.del(`/admin/projects/${state.projectId}/media/${removeButton.dataset.projectRemoveVideo}`);
        applyProjectResponse(result.data);
        setStatus(videoStatus, "Video removed from this project.", "success");
      } catch (error) {
        paint();
        setStatus(videoStatus, error.message || "Could not remove video", "error");
      }
    });
  }

  function projectMediaCollectExtra(form) {
    const state = form._projectMedia || {};
    const items = Array.isArray(state.items) ? state.items : [];
    const primary = items.find((entry) => entry.type === "image" && entry.isPrimary) || null;
    const video = items.find((entry) => entry.type === "video") || null;
    return {
      media_url: primary?.url || null,
      media_type: primary ? "image" : (video ? "video" : null)
    };
  }

  const projectMediaFormOptions = {
    extraBody: projectMediaExtraBody,
    onFormReady: projectMediaOnFormReady,
    collectExtra: projectMediaCollectExtra,
    afterSave: async (saved, form) => {
      const state = form._projectMedia;
      if (!state) return;
      const projectId = saved?.id || state.projectId;
      if (state.pendingImages.length) await state.uploadImages(projectId);
      if (state.pendingVideo) await state.uploadVideo(projectId);
    }
  };

  const blogFields = [
    { name: "title", label: "Title", full: true },
    { name: "status", label: "Status", type: "select", options: STATUS_OPTIONS, allowEmpty: false },
    { name: "category_id", label: "Category", type: "select", optionsFrom: "/admin/blog-categories" },
    { name: "featured", label: "Featured post", type: "checkbox" },
    { name: "reading_minutes", label: "Reading minutes", type: "number", min: 1, max: 180 },
    { name: "excerpt", label: "Excerpt", full: true, rows: 2 },
    { name: "cover_image_url", label: "Cover image URL", type: "url", full: true },
    { name: "tags", label: "Tags", type: "tags", full: true, placeholder: "AI, research, tutorials" },
    { name: "content", label: "Content (Markdown)", type: "textarea", full: true, rows: 14 },
    { name: "seo_title", label: "SEO title", full: true },
    { name: "seo_description", label: "SEO description", type: "textarea", full: true, rows: 2 }
  ];

  const RESEARCH_PAPER_MAX_BYTES = 10 * 1024 * 1024;
  const RESEARCH_PAPER_MIME_TYPES = new Set(["application/pdf", "application/x-pdf"]);
  const RESEARCH_PAPER_EXTENSIONS = new Set(["pdf"]);

  function researchPaperFilename(item) {
    return item?.paper_filename || (item?.paper_url ? item.paper_url.split("/").pop() : "") || "";
  }

  function researchPaperValidationError(file) {
    if (!file) return "Choose a PDF file first.";
    if (!file.size) return "The selected file is empty.";
    if (file.size > RESEARCH_PAPER_MAX_BYTES) return "Research paper must be 10 MB or smaller.";
    const extension = projectMediaExtension(file);
    if (!RESEARCH_PAPER_EXTENSIONS.has(extension)) return "Only PDF files are allowed.";
    if (file.type && !RESEARCH_PAPER_MIME_TYPES.has(file.type)) return "Only PDF files are allowed.";
    return "";
  }

  function researchPaperExtraBody(item) {
    const filename = researchPaperFilename(item);
    const hasPaper = Boolean(item?.paper_url);
    return `<div class="form-field full research-paper-upload">
      <label class="project-media-title">Research Paper (PDF)</label>
      <div class="project-media-upload-row">
        <div class="research-paper-current" id="research-paper-current">
          ${hasPaper ? `<span class="research-paper-file"><span aria-hidden="true">PDF</span> ${esc(filename)}</span>` : `<span class="project-media-empty">No research paper uploaded yet.</span>`}
        </div>
        <div class="project-media-file-wrap">
          <input type="file" id="research-paper-file" class="project-media-file" accept=".pdf,application/pdf" aria-label="Choose research paper PDF" ${canWrite() ? "" : "disabled"} />
          <button class="btn btn-ghost btn-sm" type="button" id="research-paper-choose" tabindex="-1" ${canWrite() ? "" : "disabled"}>Choose PDF</button>
        </div>
        <span class="project-media-selected" id="research-paper-selected">No PDF selected</span>
        <button class="btn btn-primary btn-sm" type="button" id="research-paper-upload" disabled>Upload PDF</button>
        <button class="btn btn-ghost btn-sm danger" type="button" id="research-paper-remove" ${hasPaper && canWrite() ? "" : "disabled"}>Remove PDF</button>
      </div>
      <div class="project-media-progress" id="research-paper-progress" hidden aria-hidden="true"><span id="research-paper-progress-bar"></span></div>
      <span class="project-media-status" id="research-paper-status" role="status" aria-live="polite">PDF only · maximum 10 MB. Uploading replaces the existing paper.</span>
    </div>`;
  }

  function researchPaperOnFormReady(form, item) {
    const state = {
      researchId: item?.id || null,
      paperUrl: item?.paper_url || "",
      paperFilename: researchPaperFilename(item),
      pendingFile: null
    };
    form._researchPaper = state;
    const current = form.querySelector("#research-paper-current");
    const fileInput = form.querySelector("#research-paper-file");
    const chooseButton = form.querySelector("#research-paper-choose");
    const uploadButton = form.querySelector("#research-paper-upload");
    const removeButton = form.querySelector("#research-paper-remove");
    const selected = form.querySelector("#research-paper-selected");
    const status = form.querySelector("#research-paper-status");
    const progress = form.querySelector("#research-paper-progress");
    const progressBar = form.querySelector("#research-paper-progress-bar");

    function setStatus(message, tone) {
      status.textContent = message;
      status.className = `project-media-status${tone ? ` ${tone}` : ""}`;
    }

    function setProgress(percent, visible = true) {
      progress.hidden = !visible;
      progress.setAttribute("aria-hidden", visible ? "false" : "true");
      progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }

    function paint() {
      current.innerHTML = state.paperUrl
        ? `<span class="research-paper-file"><span aria-hidden="true">PDF</span> ${esc(state.paperFilename || "Research paper")}</span>`
        : `<span class="project-media-empty">No research paper uploaded yet.</span>`;
      removeButton.disabled = !state.paperUrl || !canWrite();
    }

    function applyResult(data) {
      const research = data?.research || data;
      if (research) {
        state.paperUrl = research.paper_url || "";
        state.paperFilename = researchPaperFilename(research);
        state.researchId = research.id || state.researchId;
      }
      paint();
    }

    function clearPending() {
      state.pendingFile = null;
      fileInput.value = "";
      selected.textContent = "No PDF selected";
      uploadButton.disabled = true;
    }

    state.uploadPaper = async function uploadPaper(researchId = state.researchId) {
      const file = state.pendingFile;
      if (!file) return;
      const error = researchPaperValidationError(file);
      if (error) {
        setStatus(error, "error");
        throw new Error(error);
      }
      if (!researchId) throw new Error("Save the research record before uploading a PDF.");
      uploadButton.disabled = true;
      removeButton.disabled = true;
      setProgress(0);
      setStatus("Uploading research paper… 0%", "");
      const formData = new FormData();
      formData.append("file", file);
      const result = await api.upload(`/admin/research/${researchId}/paper`, formData, {
        auth: true,
        onProgress: (percent) => {
          setProgress(percent);
          setStatus(`Uploading research paper… ${percent}%`, "");
        }
      });
      clearPending();
      applyResult(result.data);
      setStatus("Research paper uploaded successfully.", "success");
      setProgress(100);
      setTimeout(() => setProgress(0, false), 700);
    };

    chooseButton.addEventListener("click", () => fileInput.click());

    fileInput.addEventListener("change", () => {
      const file = fileInput.files[0];
      setProgress(0, false);
      const error = researchPaperValidationError(file);
      if (error) {
        clearPending();
        fileInput.setAttribute("aria-invalid", "true");
        setStatus(error, "error");
        return;
      }
      fileInput.removeAttribute("aria-invalid");
      state.pendingFile = file;
      selected.textContent = `${file.name} · ${bytes(file.size)}`;
      uploadButton.disabled = !(state.researchId && canWrite());
      setStatus(state.researchId ? "Ready to upload PDF to this research record." : "Ready to upload. Save the research record to publish this PDF.", "");
    });

    uploadButton.addEventListener("click", async () => {
      try {
        await state.uploadPaper();
      } catch (error) {
        setProgress(0, false);
        setStatus(error.message || "Research paper upload failed", "error");
        uploadButton.disabled = !state.pendingFile || !state.researchId || !canWrite();
        removeButton.disabled = !state.paperUrl || !canWrite();
      }
    });

    removeButton.addEventListener("click", async () => {
      if (!state.researchId || !state.paperUrl) return;
      if (!(await confirmAction("Remove the uploaded research paper from this record?"))) return;
      removeButton.disabled = true;
      uploadButton.disabled = true;
      setStatus("Removing research paper…", "");
      try {
        const result = await api.del(`/admin/research/${state.researchId}/paper`);
        applyResult(result.data);
        setStatus("Research paper removed.", "success");
      } catch (error) {
        setStatus(error.message || "Could not remove research paper", "error");
      } finally {
        uploadButton.disabled = !state.pendingFile || !state.researchId || !canWrite();
        removeButton.disabled = !state.paperUrl || !canWrite();
      }
    });

    paint();
    return () => {};
  }

  function researchPaperCollectExtra() {
    return {};
  }

  const researchPaperFormOptions = {
    extraBody: researchPaperExtraBody,
    onFormReady: researchPaperOnFormReady,
    collectExtra: researchPaperCollectExtra,
    afterSave: async (saved, form) => {
      const state = form._researchPaper;
      if (!state) return;
      const researchId = saved?.id || state.researchId;
      state.researchId = researchId;
      if (state.pendingFile) await state.uploadPaper(researchId);
    }
  };

  const researchFields = [
    { name: "title", label: "Title", full: true },
    { name: "status", label: "Status", type: "select", options: STATUS_OPTIONS, allowEmpty: false },
    { name: "publication_status", label: "Publication status", placeholder: "Unpublished / under review" },
    { name: "sample_size", label: "Sample size" },
    { name: "institutions_count", label: "Institutions" },
    { name: "is_featured", label: "Featured research", type: "checkbox" },
    { name: "abstract", label: "Abstract", type: "textarea", full: true, rows: 5 },
    { name: "methodology", label: "Methodology", type: "textarea", full: true, rows: 4 },
    { name: "dataset_url", label: "Dataset URL", type: "url" },
    { name: "notes", label: "Notes", type: "textarea", full: true, rows: 2 },
    { name: "metrics", label: "Metrics (JSON array)", type: "json", full: true, hint: '[{"name":"Accuracy","value":"0.86","unit":"score"}]' }
  ];

  const educationFields = [
    { name: "institution", label: "Institution", full: true },
    { name: "qualification", label: "Qualification", full: true },
    { name: "field_of_study", label: "Field of study" },
    { name: "location", label: "Location" },
    { name: "start_year", label: "Start year" },
    { name: "end_year", label: "End year" },
    { name: "grade", label: "Grade / class" },
    { name: "display_order", label: "Display order", type: "number", min: 0 },
    { name: "is_visible", label: "Visible on site", type: "checkbox", default: true },
    { name: "description", label: "Description", type: "textarea", full: true, rows: 3 }
  ];

  const experienceFields = [
    { name: "organization", label: "Organization", full: true },
    { name: "role", label: "Role", full: true },
    { name: "employment_type", label: "Employment type", placeholder: "Internship, Freelance…" },
    { name: "location", label: "Location" },
    { name: "start_date", label: "Start date", type: "date" },
    { name: "end_date", label: "End date", type: "date" },
    { name: "is_current", label: "Current role", type: "checkbox" },
    { name: "display_order", label: "Display order", type: "number", min: 0 },
    { name: "is_visible", label: "Visible on site", type: "checkbox", default: true },
    { name: "achievements", label: "Highlights", type: "tags", full: true, placeholder: "Built X, Improved Y" },
    { name: "description", label: "Description", type: "textarea", full: true, rows: 4 }
  ];

  const achievementFields = [
    { name: "title", label: "Title", full: true },
    { name: "category", label: "Category" },
    { name: "issuer", label: "Issuer" },
    { name: "date", label: "Date", type: "date" },
    { name: "url", label: "Reference URL", type: "url" },
    { name: "is_featured", label: "Featured", type: "checkbox" },
    { name: "is_visible", label: "Visible on site", type: "checkbox", default: true },
    { name: "description", label: "Description", type: "textarea", full: true, rows: 3 }
  ];

  const skillFields = [
    { name: "name", label: "Skill name", full: true },
    { name: "category_id", label: "Category", type: "select", optionsFrom: "/admin/skill-categories", allowEmpty: false },
    { name: "proficiency", label: "Proficiency (0–100)", type: "number", min: 0, max: 100 },
    { name: "icon", label: "Icon" },
    { name: "display_order", label: "Display order", type: "number", min: 0 },
    { name: "is_featured", label: "Featured", type: "checkbox" },
    { name: "is_visible", label: "Visible on site", type: "checkbox", default: true }
  ];

  const platformFields = [
    { name: "name", label: "Platform name", full: true },
    { name: "website_url", label: "Website URL", type: "url", full: true },
    { name: "logo_url", label: "Logo URL", type: "url", full: true },
    { name: "description", label: "Description", type: "textarea", full: true, rows: 3 },
    { name: "is_active", label: "Active", type: "checkbox" },
    { name: "display_order", label: "Display order", type: "number", min: 0 }
  ];

  const labFields = [
    { name: "name", label: "Lab name", full: true },
    { name: "platform_id", label: "Platform", type: "select", optionsFrom: "/admin/hands-on-lab-platforms", allowEmpty: false },
    { name: "category", label: "Category", placeholder: "e.g. Penetration Testing, Cloud, Networking" },
    { name: "difficulty", label: "Difficulty", type: "select", options: [{ value: "beginner", label: "Beginner" }, { value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" }], allowEmpty: false },
    { name: "short_description", label: "Short description", type: "textarea", rows: 2 },
    { name: "detailed_description", label: "Detailed description", type: "textarea", rows: 4 },
    { name: "skills_practised", label: "Skills practised", type: "tags", placeholder: "Comma-separated skills" },
    { name: "completion_date", label: "Completion date", type: "date" },
    { name: "lab_url", label: "Lab URL", type: "url", full: true },
    { name: "proof_url", label: "Proof URL", type: "url", full: true },
    { name: "featured", label: "Featured", type: "checkbox" },
    { name: "status", label: "Status", type: "select", options: [{ value: "draft", label: "Draft" }, { value: "published", label: "Published" }], allowEmpty: false },
    { name: "display_order", label: "Display order", type: "number", min: 0 }
  ];

  const certificateFields = [
    { name: "title", label: "Title", full: true },
    { name: "issuer", label: "Issuer", full: true },
    { name: "category_id", label: "Category", type: "select", optionsFrom: "/admin/certificate-categories", addNew: true },
    { name: "status", label: "Status", type: "select", options: STATUS_OPTIONS, allowEmpty: false },
    { name: "issue_date", label: "Issue date", type: "date" },
    { name: "expiry_date", label: "Expiry date", type: "date" },
    { name: "credential_id", label: "Credential ID" },
    { name: "verification_url", label: "Verification URL", type: "url", full: true },
    { name: "file_type", label: "File type", placeholder: "pdf, png" },
    { name: "featured", label: "Featured", type: "checkbox" },
    { name: "description", label: "Description", type: "textarea", full: true, rows: 3 }
  ];

  const testimonialFields = [
    { name: "author_name", label: "Author name", full: true },
    { name: "author_role", label: "Author role" },
    { name: "organization", label: "Organization" },
    { name: "rating", label: "Rating (1–5)", type: "number", min: 1, max: 5 },
    { name: "avatar_url", label: "Avatar URL", type: "url" },
    { name: "is_approved", label: "Approved", type: "checkbox" },
    { name: "is_featured", label: "Featured", type: "checkbox" },
    { name: "content", label: "Testimonial", type: "textarea", full: true, rows: 4 }
  ];

  const ROUTES = {};

  ROUTES.dashboard = async function dashboard() {
    view.innerHTML = `<div class="empty"><strong>Loading dashboard…</strong>Gathering analytics.</div>`;
    const result = await api.get("/admin/dashboard");
    const data = result.data || {};
    const stats = data.stats || {};
    const series = data.daily_series || [];
    const max = Math.max(1, ...series.map((row) => row.page_views || 0));
    const popular = [...(data.popular?.projects || []).map((item) => ({ ...item, type: "Project" })), ...(data.popular?.blog_posts || []).map((item) => ({ ...item, type: "Article" }))].slice(0, 5);
    const sources = (data.traffic_sources || []).slice(0, 6);
    const sourceMax = Math.max(1, ...sources.map((row) => row.count || 0));

    const cards = [
      ["Visitors", stats.total_visitors || 0, "All-time unique visitors", "accent"],
      ["Page views", stats.total_page_views || 0, "Last 30 days", "info"],
      ["Messages", stats.new_contact_messages || 0, `${stats.total_contact_messages || 0} total received`, "warn"],
      ["Projects", stats.published_projects || 0, `${stats.total_projects || 0} total · ${stats.published_projects || 0} published`, ""],
      ["Blog posts", stats.published_blog_posts || 0, `${stats.total_blog_posts || 0} total`, ""],
      ["CV downloads", stats.cv_downloads || 0, "Tracked downloads", "accent"]
    ];

    view.innerHTML = `
      <div class="view-head">
        <div><h1>Dashboard</h1><p>Verified platform activity at a glance.</p></div>
        <div class="view-actions">
          <a class="btn btn-ghost btn-sm" href="#/analytics">Full analytics</a>
          <button class="btn btn-primary btn-sm" type="button" id="quick-project">+ New project</button>
        </div>
      </div>
      <div class="stat-grid">
        ${cards
          .map(
            ([label, value, meta, tone]) =>
              `<div class="stat-card ${tone}"><div class="stat-card-label">${esc(label)}</div><div class="stat-card-value">${esc(value)}</div><div class="stat-card-meta">${esc(meta)}</div></div>`
          )
          .join("")}
      </div>
      <div class="split">
        <div class="panel">
          <div class="panel-head"><div><h2>Traffic · last 30 days</h2><p>Page views by day</p></div><span class="note">${series.length} active days</span></div>
          <div class="panel-body">
            ${
              series.length
                ? `<div class="bars">${series
                    .map((row) => `<div class="bar" style="height:${Math.max(3, Math.round(((row.page_views || 0) / max) * 130))}px" title="${esc(row.date)} · ${row.page_views} views"></div>`)
                    .join("")}</div>
                   <div class="bar-label"><span>${esc(series[0].date)}</span><span>${esc(series[series.length - 1].date)}</span></div>`
                : `<div class="empty"><strong>No traffic yet</strong>Page views will appear after visitors browse the public site (analytics may be disabled).</div>`
            }
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Traffic sources</h2><a class="text-link" href="#/analytics">Details</a></div>
          <div class="panel-body">
            ${
              sources.length
                ? sources
                    .map(
                      (row) =>
                        `<div class="source-row"><span class="source-bar" style="width:${Math.max(4, Math.round((row.count / sourceMax) * 70))}px"></span><span class="source-name">${esc(row.source)}</span><span class="source-value">${row.count}</span></div>`
                    )
                    .join("")
                : `<div class="empty"><strong>No referrers recorded</strong>Traffic source attribution appears once tracked events arrive.</div>`
            }
          </div>
        </div>
      </div>
      <div class="split" style="margin-top:1rem">
        <div class="panel">
          <div class="panel-head"><h2>Popular content</h2><span class="note">By views</span></div>
          <div class="panel-body">
            ${
              popular.length
                ? `<ul class="list-simple">${popular
                    .map(
                      (item, index) =>
                        `<li><span class="list-rank">${index + 1}</span><span class="list-main"><strong>${esc(item.title)}</strong><span>${esc(item.type)}</span></span><span class="list-value">${item.views || 0}</span></li>`
                    )
                    .join("")}</ul>`
                : `<div class="empty"><strong>No content views yet</strong>Publish projects or articles to see ranking.</div>`
            }
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Recent activity</h2><a class="text-link" href="#/activity">All logs</a></div>
          <div class="panel-body tight">
            ${
              (data.recent_activity || []).length
                ? `<ul class="activity-list">${data.recent_activity
                    .map(
                      (entry) =>
                        `<li><span class="activity-dot"></span><div class="activity-main"><strong>${esc(entry.action)}</strong><span>${esc(entry.user_name || "System")}${entry.entity_type ? ` · ${esc(entry.entity_type)}` : ""}</span></div><time>${esc(fmtDateShort(entry.created_at))}</time></li>`
                    )
                    .join("")}</ul>`
                : `<div class="empty"><strong>No activity yet</strong>Actions appear here as you manage the platform.</div>`
            }
          </div>
        </div>
      </div>`;

    $("#quick-project").addEventListener("click", () =>
      resourceForm({
        title: "New project",
        endpoint: "/admin/projects",
        fields: projectFields,
        wide: true,
        ...projectMediaFormOptions,
        after: () => {
          toast("Project created", "success");
        }
      })
    );
  };

  ROUTES.profile = async function profile() {
    view.innerHTML = `<div class="empty"><strong>Loading profile…</strong></div>`;
    const result = await api.get("/admin/profile", { cache: "no-store" });
    let data = result.data || {};
    const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
    const AVATAR_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
    const AVATAR_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
    const MAX_RESUME_BYTES = 5 * 1024 * 1024;
    const RESUME_MIME_TYPES = new Set(["application/pdf", "application/x-pdf", "application/octet-stream"]);
    const fields = [
      { name: "full_name", label: "Full name", full: true },
      { name: "professional_title", label: "Professional title", full: true },
      { name: "email", label: "Email", type: "email" },
      { name: "phone", label: "Phone" },
      { name: "location", label: "Location" },
      { name: "github_username", label: "GitHub username" },
      { name: "github_url", label: "GitHub URL", type: "url" },
      { name: "linkedin_url", label: "LinkedIn URL", type: "url" },
      { name: "website_url", label: "Website URL", type: "url" },
      {
        name: "avatar_url",
        label: "Avatar URL",
        type: "text",
        full: true,
        placeholder: "https://example.com/avatar.jpg or /uploads/media/avatar.jpg",
        extra: `
          <div class="avatar-upload">
            <div class="avatar-upload-preview" id="avatar-upload-preview" aria-live="polite"></div>
            <input type="file" id="avatar-file-input" class="avatar-file-input" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" aria-label="Choose profile image" />
            <button class="btn btn-ghost btn-sm" type="button" id="avatar-upload-button" ${canWrite() ? "" : "disabled"}>Upload Profile Image</button>
            <span class="avatar-upload-status" id="avatar-upload-status" role="status" aria-live="polite">JPG, JPEG, PNG or WebP · maximum 5 MB</span>
          </div>`
      },
      { name: "interests", label: "Interests", type: "tags" },
      { name: "languages", label: "Languages", type: "tags" },
      { name: "summary", label: "Professional summary", type: "textarea", full: true, rows: 3 },
      { name: "about", label: "About", type: "textarea", full: true, rows: 7 },
      { name: "career_goals", label: "Career goals", type: "textarea", full: true, rows: 4 }
    ];

    function resumeFilename(url) {
      const clean = String(url || "").split(/[?#]/)[0];
      const last = clean.split("/").pop() || "";
      try {
        return decodeURIComponent(last) || "Resume.pdf";
      } catch (_error) {
        return last || "Resume.pdf";
      }
    }

    function resumeCurrentHtml(url, version) {
      const resumeSafeUrl = cacheBustUrl(url, version);
      if (!resumeSafeUrl) return `<span class="resume-current-name">None uploaded yet</span>`;
      return `<span class="resume-current-name">Current: ${esc(resumeFilename(resumeSafeUrl))}</span>`;
    }

    view.innerHTML = `
      <div class="view-head"><div><h1>Profile</h1><p>Public identity, links and narrative. Only verified details should be published.</p></div>
        <div class="view-actions"><a class="btn btn-ghost btn-sm" href="../about.html" target="_blank" rel="noopener">Preview about page ↗</a></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Portfolio identity</h2><span class="note">Last saved ${esc(fmtDateShort(data.updated_at))}</span></div>
        <div class="panel-body">
          <form class="profile-form" id="profile-form">
            <div class="form-error" id="profile-error"></div>
            ${fieldsHtml(fields, data)}
            <div class="form-field full resume-upload">
              <label class="resume-section-title">Resume / CV</label>
              <div class="resume-upload-current" id="resume-current">${resumeCurrentHtml(data.resume_url, data.updated_at)}</div>
              <div class="resume-file-row">
                <div class="resume-file-wrap">
                  <input type="file" id="resume-file-input" class="resume-file-input" accept=".pdf,application/pdf" aria-label="Choose PDF File" />
                  <button class="btn btn-ghost btn-sm" type="button" id="resume-choose-button" tabindex="-1">Choose PDF File</button>
                </div>
                <span class="resume-selected-name" id="resume-selected-name">No PDF selected</span>
              </div>
              <div class="resume-action-row">
                <button class="btn btn-primary btn-sm" type="button" id="resume-upload-button" ${canWrite() ? "" : "disabled"}>Upload Resume</button>
                <button class="btn btn-ghost btn-sm" type="button" id="resume-preview-button" ${data.resume_url ? "" : "disabled"}>Preview Resume</button>
                <button class="btn btn-ghost btn-sm" type="button" id="resume-download-button" ${data.resume_url ? "" : "disabled"}>Download Resume</button>
              </div>
              <div class="resume-progress" id="resume-progress" hidden aria-hidden="true"><span id="resume-progress-bar"></span></div>
              <span class="resume-upload-status" id="resume-upload-status" role="status" aria-live="polite">${data.resume_url ? "Choose a PDF to replace the current resume. " : ""}PDF only · maximum 5 MB</span>
            </div>
            <div style="margin-top:1rem;display:flex;justify-content:flex-end">
              <button class="btn btn-primary btn-sm" type="submit" ${canWrite() ? "" : "disabled"}>Save profile</button>
            </div>
          </form>
        </div>
      </div>`;
    const form = $("#profile-form");
    const avatarUrlInput = form.elements.avatar_url;
    const avatarFileInput = $("#avatar-file-input");
    const avatarUploadButton = $("#avatar-upload-button");
    const avatarPreview = $("#avatar-upload-preview");
    const avatarStatus = $("#avatar-upload-status");
    const resumeFileInput = $("#resume-file-input");
    const resumeChooseButton = $("#resume-choose-button");
    const resumeUploadButton = $("#resume-upload-button");
    const resumePreviewButton = $("#resume-preview-button");
    const resumeDownloadButton = $("#resume-download-button");
    const resumeSelectedName = $("#resume-selected-name");
    const resumeCurrent = $("#resume-current");
    const resumeStatus = $("#resume-upload-status");
    const resumeProgress = $("#resume-progress");
    const resumeProgressBar = $("#resume-progress-bar");
    let avatarObjectUrl = "";

    function safeAvatarUrl(value, version = data.updated_at) {
      return cacheBustUrl(value, version);
    }

    function setAvatarStatus(message, tone) {
      avatarStatus.textContent = message;
      avatarStatus.className = `avatar-upload-status${tone ? ` ${tone}` : ""}`;
    }

    function showAvatarPreview(url, label, version) {
      if (avatarObjectUrl) {
        URL.revokeObjectURL(avatarObjectUrl);
        avatarObjectUrl = "";
      }
      const safeUrl = safeAvatarUrl(url, version);
      if (safeUrl) {
        avatarPreview.innerHTML = `<img src="${esc(safeUrl)}" alt="${esc(label || "Profile image preview")}" />`;
        const image = avatarPreview.querySelector("img");
        image.addEventListener("error", () => {
          if (avatarPreview.querySelector("img") === image) {
            avatarPreview.textContent = initials(data.full_name || "?");
          }
        }, { once: true });
      } else {
        avatarPreview.textContent = initials(data.full_name || "?");
      }
    }

    function avatarValidationError(file) {
      if (!file) return "Choose an image first.";
      if (file.size > MAX_AVATAR_BYTES) return "Image must be 5 MB or smaller.";
      if (file.size === 0) return "The selected file is empty.";
      const extension = (file.name.split(".").pop() || "").toLowerCase();
      if (!AVATAR_EXTENSIONS.has(extension)) return "Only JPG, JPEG, PNG and WebP images are allowed.";
      if (file.type && !AVATAR_MIME_TYPES.has(file.type)) return "Only JPG, JPEG, PNG and WebP images are allowed.";
      return "";
    }

    function setResumeStatus(message, tone) {
      resumeStatus.textContent = message;
      resumeStatus.className = `resume-upload-status${tone ? ` ${tone}` : ""}`;
    }

    function currentResumeUrl() {
      return cacheBustUrl(data.resume_url, data.updated_at);
    }

    function showResumeCurrent(url, version) {
      resumeCurrent.innerHTML = resumeCurrentHtml(url, version);
      const hasResume = Boolean(cacheBustUrl(url, version));
      resumePreviewButton.disabled = !hasResume;
      resumeDownloadButton.disabled = !hasResume;
    }

    function setResumeProgress(percent, visible = true) {
      resumeProgress.hidden = !visible;
      resumeProgress.setAttribute("aria-hidden", visible ? "false" : "true");
      resumeProgressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }

    function resumeValidationError(file) {
      if (!file) return "Choose a PDF first.";
      if (file.size > MAX_RESUME_BYTES) return "Resume must be 5 MB or smaller.";
      if (file.size === 0) return "The selected file is empty.";
      const extension = (file.name.split(".").pop() || "").toLowerCase();
      if (extension !== "pdf") return "Only PDF files are allowed.";
      if (file.type && !RESUME_MIME_TYPES.has(file.type)) return "Only PDF files are allowed.";
      return "";
    }

    activeCleanup = () => {
      if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    };

    showAvatarPreview(data.avatar_url, data.full_name);

    avatarUrlInput.addEventListener("input", () => {
      showAvatarPreview(avatarUrlInput.value, data.full_name);
      setAvatarStatus("Preview updated. Save profile to publish.", "");
    });

    avatarFileInput.addEventListener("change", () => {
      const file = avatarFileInput.files[0];
      const error = avatarValidationError(file);
      if (error) {
        avatarFileInput.value = "";
        avatarFileInput.setAttribute("aria-invalid", "true");
        showAvatarPreview(avatarUrlInput.value, data.full_name);
        setAvatarStatus(error, "error");
        return;
      }
      avatarFileInput.removeAttribute("aria-invalid");
      const objectUrl = URL.createObjectURL(file);
      showAvatarPreview(objectUrl, file.name);
      avatarObjectUrl = objectUrl;
      setAvatarStatus(`${file.name} · ${bytes(file.size)} · ready to upload`, "");
    });

    avatarUploadButton.addEventListener("click", async () => {
      const file = avatarFileInput.files[0];
      const error = avatarValidationError(file);
      if (error) {
        avatarFileInput.setAttribute("aria-invalid", "true");
        setAvatarStatus(error, "error");
        return;
      }
      avatarUploadButton.disabled = true;
      setAvatarStatus("Uploading…", "");
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("kind", "image");
        const result = await api.post("/admin/media", formData, { formData: true });
        const uploadedUrl = result.data?.url || "";
        if (!uploadedUrl) throw new Error("Upload succeeded but no image URL was returned.");
        setAvatarStatus("Publishing uploaded image…", "");
        const saved = await api.put("/admin/profile", { avatar_url: uploadedUrl });
        data.avatar_url = saved.data?.avatar_url || uploadedUrl;
        data.updated_at = saved.data?.updated_at || data.updated_at;
        avatarUrlInput.value = data.avatar_url;
        avatarFileInput.value = "";
        avatarFileInput.removeAttribute("aria-invalid");
        showAvatarPreview(data.avatar_url, file.name, data.updated_at);
        setAvatarStatus("Uploaded and published to the public profile.", "success");
        toast("Profile image published", "success");
      } catch (error) {
        setAvatarStatus(error.message || "Upload failed", "error");
      } finally {
        avatarUploadButton.disabled = false;
      }
    });

    resumeChooseButton.addEventListener("click", () => resumeFileInput.click());

    resumeFileInput.addEventListener("change", () => {
      const file = resumeFileInput.files[0];
      const error = resumeValidationError(file);
      setResumeProgress(0, false);
      if (error) {
        resumeFileInput.value = "";
        resumeSelectedName.textContent = "No PDF selected";
        resumeFileInput.setAttribute("aria-invalid", "true");
        setResumeStatus(error, "error");
        return;
      }
      resumeFileInput.removeAttribute("aria-invalid");
      resumeSelectedName.textContent = file.name;
      setResumeStatus(`${file.name} · ${bytes(file.size)} · ready to upload`, "");
    });

    resumePreviewButton.addEventListener("click", () => {
      const url = currentResumeUrl();
      if (url) window.open(url, "_blank", "noopener");
    });

    resumeDownloadButton.addEventListener("click", () => {
      const url = currentResumeUrl();
      if (!url) return;
      const link = document.createElement("a");
      link.href = url;
      link.download = resumeFilename(url);
      document.body.appendChild(link);
      link.click();
      link.remove();
    });

    resumeUploadButton.addEventListener("click", async () => {
      const file = resumeFileInput.files[0];
      const error = resumeValidationError(file);
      if (error) {
        resumeFileInput.setAttribute("aria-invalid", "true");
        setResumeStatus(error, "error");
        return;
      }
      resumeUploadButton.disabled = true;
      setResumeProgress(0);
      setResumeStatus("Uploading… 0%", "");
      try {
        const formData = new FormData();
        formData.append("file", file);
        const result = await api.upload("/admin/profile/resume", formData, {
          auth: true,
          onProgress: (percent) => {
            setResumeProgress(percent);
            setResumeStatus(`Uploading… ${percent}%`, "");
          }
        });
        const uploadedUrl = result.data?.url || result.data?.profile?.resume_url || "";
        if (!uploadedUrl) throw new Error("Upload succeeded but no resume URL was returned.");
        const refreshed = await api.get("/admin/profile", { cache: "no-store" });
        data = refreshed.data || data;
        if (!data.resume_url) data.resume_url = uploadedUrl;
        showResumeCurrent(data.resume_url, data.updated_at);
        resumeFileInput.value = "";
        resumeSelectedName.textContent = "No PDF selected";
        resumeFileInput.removeAttribute("aria-invalid");
        setResumeProgress(100);
        setResumeStatus(
          `Uploaded ${result.data?.filename || resumeFilename(data.resume_url)} and published to the public profile.`,
          "success"
        );
        toast("Resume published", "success");
        setTimeout(() => setResumeProgress(0, false), 700);
      } catch (error) {
        setResumeProgress(0, false);
        setResumeStatus(error.message || "Upload failed", "error");
      } finally {
        resumeUploadButton.disabled = false;
      }
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#profile-error");
      errorBox.classList.remove("show");
      try {
        await api.put("/admin/profile", collectFields(fields, form));
        toast("Profile saved", "success");
      } catch (error) {
        errorBox.textContent = error.message || "Unable to save";
        errorBox.classList.add("show");
      }
    });
  };

  ROUTES.projects = genericResource({
    title: "Projects",
    singular: "project",
    description: "Drag rows to set the public portfolio order. Featured projects stay above other projects.",
    endpoint: "/admin/projects",
    wide: true,
    fields: projectFields,
    formOptions: projectMediaFormOptions,
    prepareItem: (item) => ({ category_id: item.category?.id ?? null }),
    reorder: {
      endpoint: "/admin/projects/order",
      successMessage: "Project order saved"
    },
    filters: [
      { key: "status", label: "Statuses", options: STATUS_OPTIONS },
      { key: "featured", label: "Featured state", options: [{ value: "true", label: "Featured" }, { value: "false", label: "Not featured" }] }
    ],
    columns: [
      {
        label: "Project",
        render: (item) => `<div class="cell-title">${esc(item.title)}</div><div class="cell-sub">${esc(item.project_type || item.slug)}</div>`
      },
      { label: "Status", render: (item) => statusBadge(item.status) },
      { label: "Featured", render: (item) => boolBadge(item.featured, ["Featured", "—"]) },
      { label: "Tech", render: (item) => `<div class="chip-set">${(item.technologies || []).slice(0, 4).map((tech) => `<span class="badge">${esc(tech)}</span>`).join("") || "—"}</div>` },
      { label: "Views", render: (item) => esc(item.views ?? 0) },
      { label: "Updated", render: (item) => `<span class="cell-nowrap">${esc(fmtDateShort(item.updated_at))}</span>` }
    ]
  });

  ROUTES.research = genericResource({
    title: "Research",
    singular: "research record",
    description: "Academic work, methodology and reported metrics.",
    endpoint: "/admin/research",
    wide: true,
    fields: researchFields,
    formOptions: researchPaperFormOptions,
    filters: [{ key: "status", label: "Statuses", options: STATUS_OPTIONS }],
    columns: [
      { label: "Research", render: (item) => `<div class="cell-title">${esc(item.title)}</div><div class="cell-sub">${esc(item.publication_status || item.slug)}</div>` },
      { label: "Status", render: (item) => statusBadge(item.status) },
      { label: "Featured", render: (item) => boolBadge(item.is_featured, ["Yes", "—"]) },
      { label: "Sample", render: (item) => esc(item.sample_size || "—") },
      { label: "Created", render: (item) => `<span class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</span>` }
    ]
  });

  ROUTES.blog = genericResource({
    title: "Blog",
    singular: "post",
    description: "Articles, drafts and SEO metadata.",
    endpoint: "/admin/blogs",
    wide: true,
    fields: blogFields,
    prepareItem: (item) => ({ category_id: item.category?.id ?? null }),
    filters: [
      { key: "status", label: "Statuses", options: STATUS_OPTIONS },
      { key: "featured", label: "Featured state", options: [{ value: "true", label: "Featured" }, { value: "false", label: "Not featured" }] }
    ],
    columns: [
      { label: "Post", render: (item) => `<div class="cell-title">${esc(item.title)}</div><div class="cell-sub">${esc(item.slug)}</div>` },
      { label: "Status", render: (item) => statusBadge(item.status) },
      { label: "Tags", render: (item) => `<div class="chip-set">${(item.tags || []).slice(0, 3).map((tag) => `<span class="badge">${esc(tag)}</span>`).join("") || "—"}</div>` },
      { label: "Reading", render: (item) => `${esc(item.reading_minutes || 1)} min` },
      { label: "Views", render: (item) => esc(item.views ?? 0) },
      { label: "Updated", render: (item) => `<span class="cell-nowrap">${esc(fmtDateShort(item.updated_at))}</span>` }
    ]
  });

  ROUTES.education = genericResource({
    title: "Education",
    singular: "education record",
    description: "Academic history displayed on the about page.",
    endpoint: "/admin/education",
    fields: educationFields,
    columns: [
      { label: "Qualification", render: (item) => `<div class="cell-title">${esc(item.qualification)}</div><div class="cell-sub">${esc(item.institution)}</div>` },
      { label: "Period", render: (item) => `${esc(item.start_year || "—")} – ${esc(item.end_year || "Present")}` },
      { label: "Grade", render: (item) => esc(item.grade || "—") },
      { label: "Order", render: (item) => esc(item.display_order ?? 0) },
      { label: "Visible", render: (item) => boolBadge(item.is_visible, ["Visible", "Hidden"], "success") }
    ]
  });

  ROUTES.experience = genericResource({
    title: "Experience",
    singular: "experience record",
    description: "Verified roles only. Leave empty if there is nothing to publish.",
    endpoint: "/admin/experience",
    fields: experienceFields,
    columns: [
      { label: "Role", render: (item) => `<div class="cell-title">${esc(item.role)}</div><div class="cell-sub">${esc(item.organization)}</div>` },
      { label: "Period", render: (item) => `${esc(item.start_date || "—")} – ${esc(item.is_current ? "Present" : item.end_date || "—")}` },
      { label: "Type", render: (item) => esc(item.employment_type || "—") },
      { label: "Visible", render: (item) => boolBadge(item.is_visible, ["Visible", "Hidden"], "success") }
    ]
  });

  ROUTES.skills = async function skills() {
    const state = { groups: [], skills: [], q: "", expanded: new Set() };
    const groupFields = [
      { name: "name", label: "Group name", full: true },
      { name: "description", label: "Description", type: "textarea", full: true, rows: 2 },
      { name: "display_order", label: "Display order", type: "number", min: 0 }
    ];

    view.innerHTML = `
      <div class="view-head">
        <div><h1>Skills</h1><p>Manage skill groups and the skills within them. Drag groups or skills to reorder.</p></div>
        <div class="view-actions">
          <span class="reorder-status" id="skills-reorder-status" role="status" aria-live="polite">Drag groups or skills to reorder</span>
          ${canWrite() ? `<button class="btn btn-primary btn-sm" type="button" id="skills-new-group">+ New group</button>` : ""}
        </div>
      </div>
      <div class="panel">
        <div class="filter-bar">
          <div class="search-field">⌕ <input type="search" id="skills-search" placeholder="Search groups and skills…" /></div>
          <span class="result-count" id="skills-count"></span>
          <span class="note" id="skills-search-note"></span>
        </div>
        <div id="skills-list"></div>
      </div>`;

    function groupSkills(groupId) {
      return (state.skills || [])
        .filter((skill) => String(skill.category_id) === String(groupId))
        .sort((a, b) => (a.display_order || 0) - (b.display_order || 0) || String(a.name || "").localeCompare(String(b.name || "")));
    }

    function matchesQuery(item, term) {
      const t = (term || "").toLowerCase();
      return t ? String(item.name || "").toLowerCase().includes(t) : true;
    }

    function visibleGroups() {
      const term = state.q.trim();
      if (!term) return state.groups.slice();
      return state.groups.filter((group) => matchesQuery(group, term) || groupSkills(group.id).some((skill) => matchesQuery(skill, term)));
    }

    function groupSections() {
      return Array.from($("#skills-list").querySelectorAll(".skill-group-section[data-id]"));
    }

    function renderSkillRow(skill, groupId) {
      const prof = skill.proficiency == null ? "—" : `${skill.proficiency}%`;
      const icon = skill.icon ? `${esc(skill.icon)} ` : "";
      const featured = skill.is_featured ? `<span class="badge badge-success">Featured</span>` : "";
      const visible = skill.is_visible ? `<span class="badge badge-success">Visible</span>` : `<span class="badge badge-muted">Hidden</span>`;
      return `
        <div class="skill-row" data-id="${skill.id}" data-group="${groupId}">
          <button class="drag-handle" type="button" data-drag-handle data-kind="skill" data-id="${skill.id}" aria-label="Drag skill to reorder" ${!canWrite() ? "disabled" : ""}>⋮⋮</button>
          <div class="skill-main">
            <div class="skill-name">${esc(skill.name)}</div>
            <div class="skill-meta">${icon}${esc(prof)}${featured}${visible}</div>
          </div>
          <div class="skill-actions">
            ${canWrite() ? `<button type="button" data-action="edit-skill" data-id="${skill.id}">Edit</button>` : ""}
            ${canWrite() ? `<button type="button" class="danger" data-action="delete-skill" data-id="${skill.id}">Delete</button>` : ""}
          </div>
        </div>`;
    }

    function render() {
      const list = $("#skills-list");
      const count = $("#skills-count");
      const note = $("#skills-search-note");
      const term = state.q.trim();
      const groups = visibleGroups();
      if (term) {
        state.groups.forEach((group) => {
          if (!state.expanded.has(group.id) && !matchesQuery(group, term) && groupSkills(group.id).some((skill) => matchesQuery(skill, term))) {
            state.expanded.add(group.id);
          }
        });
      }
      count.textContent = `${groups.length} group${groups.length !== 1 ? "s" : ""}`;
      if (note) note.textContent = term ? (groups.length ? `Showing matches for “${esc(term)}”` : `No matches for “${esc(term)}”.`) : "";

      if (!state.groups.length) {
        list.innerHTML = `<div class="empty"><strong>No skill groups yet</strong>${canWrite() ? " Add the first group to get started." : ""}</div>`;
        return;
      }
      if (!groups.length) {
        list.innerHTML = `<div class="empty"><strong>No matches</strong>${term ? `No groups or skills match “${esc(term)}”.` : ""}</div>`;
        return;
      }

      list.innerHTML = groups.map((group) => {
        const skills = groupSkills(group.id);
        const expanded = state.expanded.has(group.id);
        return `
          <div class="skill-group-section" data-id="${group.id}" data-order="${group.display_order || 0}">
            <div class="group-header" role="button" aria-expanded="${expanded}" aria-label="${esc(group.name)} group">
              <button class="drag-handle" type="button" data-drag-handle data-kind="group" data-id="${group.id}" aria-label="Drag group to reorder" ${!canWrite() ? "disabled" : ""}>⋮⋮</button>
              <button type="button" data-action="toggle-group" data-id="${group.id}" aria-label="${expanded ? "Collapse" : "Expand"} ${esc(group.name)}">${expanded ? "▾" : "▸"}</button>
              <div class="group-title"><strong>${esc(group.name)}</strong>${group.description ? `<span class="group-desc">${esc(group.description)}</span>` : ""}</div>
              <div class="group-meta"><span class="badge">${skills.length} skill${skills.length !== 1 ? "s" : ""}</span><span class="group-order">#${group.display_order || 0}</span></div>
              <div class="group-actions">
                ${canWrite() ? `<button type="button" data-action="add-skill" data-group="${group.id}">+ Add skill</button>` : ""}
                ${canWrite() ? `<button type="button" data-action="edit-group" data-id="${group.id}">Edit</button>` : ""}
                ${canWrite() ? `<button type="button" class="danger" data-action="delete-group" data-id="${group.id}">Delete</button>` : ""}
              </div>
            </div>
            <div class="group-body" id="skills-body-${group.id}" ${!expanded ? "hidden" : ""}>
              <div class="skill-list" data-group-id="${group.id}">
                ${skills.length ? skills.map((skill) => renderSkillRow(skill, group.id)).join("") : `<div class="empty-skill"><span class="muted">No skills yet</span>${canWrite() ? `<button type="button" data-action="add-skill" data-group="${group.id}">+ Add the first skill</button>` : ""}</div>`}
              </div>
            </div>
          </div>`;
      }).join("");
    }

    async function load() {
      const list = $("#skills-list");
      list.innerHTML = `<div class="empty"><strong>Loading skills…</strong></div>`;
      try {
        const [cats, skillsRes] = await Promise.all([
          api.get("/admin/skill-categories?per_page=100"),
          api.get("/admin/skills?per_page=100"),
        ]);
        state.groups = (cats.data || []).sort((a, b) => (a.display_order || 0) - (b.display_order || 0) || String(a.name || "").localeCompare(String(b.name || "")));
        state.skills = skillsRes.data || [];
        if (state.groups.length > 0) state.expanded.add(state.groups[0].id);
        render();
      } catch (error) {
        list.innerHTML = `<div class="empty"><strong>Could not load skills</strong>${esc(error.message || "Request failed")}</div>`;
      }
    }

    /* ---------------------------------------------------------------- actions */
    $("#skills-list").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (button) {
        const action = button.dataset.action;
        if (action === "toggle-group") {
          const id = button.dataset.id;
          if (state.expanded.has(id)) state.expanded.delete(id);
          else state.expanded.add(id);
          render();
          return;
        }
        const groupId = button.dataset.group;
        if (action === "add-skill") {
          resourceForm({
            title: "New skill",
            endpoint: "/admin/skills",
            fields: skillFields,
            item: groupId ? { category_id: Number(groupId) } : {},
            wide: true,
            after: load,
          });
          return;
        }
        if (action === "edit-group") {
          const group = state.groups.find((g) => String(g.id) === button.dataset.id);
          if (group) resourceForm({
            title: "Edit skill group",
            endpoint: "/admin/skill-categories",
            fields: groupFields,
            item: group,
            wide: true,
            after: load,
          });
          return;
        }
        if (action === "delete-group") {
          const group = state.groups.find((g) => String(g.id) === button.dataset.id);
          if (!group) return;
          const skillsCount = groupSkills(group.id).length;
          const message = skillsCount
            ? `Delete the skill group “${esc(group.name)}” and its ${skillsCount} skill(s)? Everything in the group will be removed.`
            : `Delete the skill group “${esc(group.name)}”?`;
          if (!(await confirmAction(message))) return;
          try {
            await api.del(`/admin/skill-categories/${button.dataset.id}`);
            toast("Group deleted", "success");
            load();
          } catch (error) {
            toast(error.message || "Delete failed", "error");
          }
          return;
        }
        if (action === "edit-skill") {
          const skill = state.skills.find((s) => String(s.id) === button.dataset.id);
          if (skill) resourceForm({
            title: "Edit skill",
            endpoint: "/admin/skills",
            fields: skillFields,
            item: skill,
            wide: true,
            after: load,
          });
          return;
        }
        if (action === "delete-skill") {
          const skill = state.skills.find((s) => String(s.id) === button.dataset.id);
          if (!skill) return;
          if (!(await confirmAction(`Delete the skill “${esc(skill.name)}”?`))) return;
          try {
            await api.del(`/admin/skills/${button.dataset.id}`);
            toast("Skill deleted", "success");
            load();
          } catch (error) {
            toast(error.message || "Delete failed", "error");
          }
          return;
        }
        return;
      }
      const header = event.target.closest(".group-header");
      if (header && !event.target.closest("button")) {
        const section = header.closest(".skill-group-section[data-id]");
        if (section) {
          const id = section.dataset.id;
          if (state.expanded.has(id)) state.expanded.delete(id);
          else state.expanded.add(id);
          render();
        }
      }
    });

    $("#skills-new-group")?.addEventListener("click", () =>
      resourceForm({ title: "New skill group", endpoint: "/admin/skill-categories", fields: groupFields, wide: true, after: load })
    );

    let searchTimer = null;
    $("#skills-search")?.addEventListener("input", (event) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = event.target.value.trim();
        render();
      }, 280);
    });

    /* ---------------------------------------------------------------- drag and drop */
    let dragState = null;

    function setDragStatus(message, tone = "") {
      const el = $("#skills-reorder-status");
      if (!el) return;
      el.textContent = message;
      el.classList.toggle("is-saving", tone === "saving");
      el.classList.toggle("is-success", tone === "success");
      el.classList.toggle("is-error", tone === "error");
    }

    function clearDragVisuals() {
      if (!dragState) return;
      $("#skills-list").classList.remove("is-reordering");
      $$(".skill-row.is-dragging, .skill-group-section.is-dragging, .skill-row.drop-before, .skill-row.drop-after, .skill-group-section.drop-before, .skill-group-section.drop-after").forEach((el) => {
        el.classList.remove("is-dragging", "drop-before", "drop-after");
        el.style.transform = "";
      });
      dragState = null;
    }

    function containerRects(selector) {
      const rects = new Map();
      $$(selector).forEach((el) => { rects.set(el.dataset.id, el.getBoundingClientRect()); });
      return rects;
    }

    async function commitDrag() {
      if (!dragState) return;
      const { kind, items, finalItems } = dragState;
      const next = finalItems || items;
      if (kind === "group") {
        const orderedIds = next.map((item) => Number(item.id));
        if (orderedIds.join(",") === items.map((item) => String(item.id)).join(",")) {
          clearDragVisuals();
          setDragStatus("Drag groups to reorder");
          return;
        }
        setDragStatus("Saving group order…", "saving");
        try {
          await api.put("/admin/skill-categories/order", { ordered_ids: orderedIds });
          setDragStatus("Group order saved", "success");
          load();
        } catch (error) {
          setDragStatus("Group order not saved", "error");
          toast(error.message || "Could not save group order", "error");
        } finally {
          setTimeout(() => setDragStatus("Drag groups to reorder"), 1200);
        }
        return;
      }
      // skill
      const targetGroupId = dragState.targetGroupId || dragState.groupId;
      let orderedIds;
      if (String(targetGroupId) === String(dragState.groupId)) {
        orderedIds = (dragState.finalItems || dragState.items).map((item) => Number(item.id));
      } else {
        // Cross-group move: target group's existing skills, then the moved skill appended.
        const targetSkills = (state.skills || [])
          .filter((s) => String(s.category_id) === String(targetGroupId))
          .sort((a, b) => (a.display_order || 0) - (b.display_order || 0) || String(a.name || "").localeCompare(String(b.name || "")))
          .map((s) => Number(s.id));
        orderedIds = [...targetSkills, Number(dragState.id)];
      }
      setDragStatus("Saving skill order…", "saving");
      try {
        await api.put("/admin/skills/order", { category_id: Number(targetGroupId), ordered_ids: orderedIds });
        setDragStatus("Skill order saved", "success");
        load();
      } catch (error) {
        setDragStatus("Skill order not saved", "error");
        toast(error.message || "Could not save skill order", "error");
      } finally {
        setTimeout(() => setDragStatus("Drag skills to reorder"), 1200);
      }
    }

    function startDrag(event) {
      const handle = event.target.closest("[data-drag-handle]");
      if (!handle || dragState || event.button !== 0) return;
      const kind = handle.dataset.kind;
      const id = handle.dataset.id;
      let row, items, from, containerSelector;
      if (kind === "group") {
        row = handle.closest(".skill-group-section[data-id]");
        if (!row) return;
        items = groupSections().map((el) => ({ id: el.dataset.id, el }));
        from = items.findIndex((entry) => entry.id === id);
        containerSelector = ".skill-group-section[data-id]";
      } else {
        row = handle.closest(".skill-row[data-id]");
        if (!row) return;
        const groupId = row.dataset.group;
        const list = $(`.skill-list[data-group-id="${groupId}"]`);
        if (!list) return;
        items = Array.from(list.querySelectorAll(".skill-row[data-id]")).map((el) => ({ id: el.dataset.id, el }));
        from = items.findIndex((entry) => entry.id === id);
        containerSelector = `.skill-list[data-group-id="${groupId}"] .skill-row[data-id]`;
        if (from < 0) return;
      }
      if (from < 0) return;
      event.preventDefault();
      try { handle.setPointerCapture(event.pointerId); } catch (_error) { /* noop */ }
      const baseRects = containerRects(containerSelector);
      dragState = {
        pointerId: event.pointerId,
        kind,
        id,
        handle,
        row,
        items,
        from,
        startY: event.clientY,
        startX: event.clientX,
        rowHeight: row.getBoundingClientRect().height || 52,
        moved: false,
        finalItems: items.slice(),
        baseRects,
        groupId: kind === "skill" ? row.dataset.group : null,
        targetGroupId: kind === "skill" ? row.dataset.group : null,
      };
      row.classList.add("is-dragging");
      $("#skills-list").classList.add("is-reordering");
      setDragStatus(kind === "group" ? "Drag group to reorder" : "Drag skill to reorder");
    }

    function moveDrag(event) {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      event.preventDefault();
      const deltaY = event.clientY - dragState.startY;
      if (Math.abs(deltaY) > 4 || Math.abs(event.clientX - dragState.startX) > 4) dragState.moved = true;
      if (!dragState.moved) return;
      dragState.row.style.transform = `translateY(${deltaY}px)`;

      if (dragState.kind === "group") {
        const rows = groupSections().filter((el) => el !== dragState.row);
        let target = rows.length;
        for (let index = 0; index < rows.length; index += 1) {
          const rect = dragState.baseRects.get(rows[index].dataset.id);
          if (rect && event.clientY < rect.top + rect.height / 2) { target = index; break; }
        }
        rows.forEach((row) => row.classList.remove("drop-before", "drop-after"));
        if (rows.length) {
          const anchor = target < rows.length ? rows[target] : rows[rows.length - 1];
          anchor.classList.add(target < rows.length ? "drop-before" : "drop-after");
        }
        const others = dragState.items.filter((_item, index) => index !== dragState.from);
        let insertAt = dragState.from;
        if (rows.length) {
          const anchor = target < rows.length ? rows[target] : rows[rows.length - 1];
          const anchorIndex = others.findIndex((item) => item.id === anchor.dataset.id);
          insertAt = target < rows.length ? anchorIndex : anchorIndex + 1;
        }
        const finalItems = others.slice();
        finalItems.splice(Math.max(0, Math.min(insertAt, others.length)), 0, dragState.items[dragState.from]);
        dragState.finalItems = finalItems;
      } else {
        // skill: reorder within group, detect cross-group move target
        const list = $(`.skill-list[data-group-id="${dragState.groupId}"]`);
        const rows = list ? Array.from(list.querySelectorAll(".skill-row[data-id]")).filter((el) => el !== dragState.row) : [];
        let target = rows.length;
        for (let index = 0; index < rows.length; index += 1) {
          const rect = dragState.baseRects.get(rows[index].dataset.id);
          if (rect && event.clientY < rect.top + rect.height / 2) { target = index; break; }
        }
        rows.forEach((row) => row.classList.remove("drop-before", "drop-after"));
        if (rows.length) {
          const anchor = target < rows.length ? rows[target] : rows[rows.length - 1];
          anchor.classList.add(target < rows.length ? "drop-before" : "drop-after");
        }
        const others = dragState.items.filter((_item, index) => index !== dragState.from);
        let insertAt = dragState.from;
        if (rows.length) {
          const anchor = target < rows.length ? rows[target] : rows[rows.length - 1];
          const anchorIndex = others.findIndex((item) => item.id === anchor.dataset.id);
          insertAt = target < rows.length ? anchorIndex : anchorIndex + 1;
        }
        const finalItems = others.slice();
        finalItems.splice(Math.max(0, Math.min(insertAt, others.length)), 0, dragState.items[dragState.from]);
        dragState.finalItems = finalItems;

        // Cross-group move target detection
        const draggedRect = dragState.row.getBoundingClientRect();
        dragState.row.style.display = "none";
        const under = document.elementFromPoint(event.clientX, event.clientY);
        dragState.row.style.display = "";
        let targetGroupId = dragState.groupId;
        if (under) {
          const header = under.closest(".group-header");
          const section = under.closest(".skill-group-section[data-id]");
          if (section && String(section.dataset.id) !== String(dragState.groupId)) targetGroupId = section.dataset.id;
          else if (header) {
            const section = header.closest(".skill-group-section[data-id]");
            if (section && String(section.dataset.id) !== String(dragState.groupId)) targetGroupId = section.dataset.id;
          }
        }
        dragState.targetGroupId = targetGroupId;

        $$(".skill-row.drop-before, .skill-row.drop-after").forEach((row) => row.classList.remove("drop-before", "drop-after"));
      }
    }

    function endDrag(event) {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      try { dragState.handle.releasePointerCapture(event.pointerId); } catch (_error) { /* noop */ }
      const commit = dragState.moved && dragState.finalItems &&
        JSON.stringify(dragState.finalItems.map((i) => i.id)) !== JSON.stringify(dragState.items.map((i) => i.id));
      clearDragVisuals();
      if (!commit) {
        setDragStatus(dragState.kind === "group" ? "Drag groups to reorder" : "Drag skills to reorder");
        return;
      }
      commitDrag();
    }

    $("#skills-list").addEventListener("pointerdown", startDrag);
    $("#skills-list").addEventListener("pointermove", moveDrag);
    $("#skills-list").addEventListener("pointerup", (event) => endDrag(event));
    $("#skills-list").addEventListener("pointercancel", (event) => { if (dragState && event.pointerId === dragState.pointerId) clearDragVisuals(); });
    $("#skills-list").addEventListener("lostpointercapture", (event) => { if (dragState && event.pointerId === dragState.pointerId) clearDragVisuals(); });

    load();
  };


  ROUTES["skill-categories"] = genericResource({
    title: "Skill groups",
    singular: "skill group",
    description: "Categories used to organise the skills grid.",
    endpoint: "/admin/skill-categories",
    fields: [
      { name: "name", label: "Name", full: true },
      { name: "description", label: "Description", type: "textarea", full: true, rows: 2 },
      { name: "display_order", label: "Display order", type: "number", min: 0 }
    ],
    columns: [
      { label: "Name", render: (item) => `<div class="cell-title">${esc(item.name)}</div><div class="cell-sub">${esc(item.slug)}</div>` },
      { label: "Description", render: (item) => esc(truncate(item.description || "—", 90)) },
      { label: "Order", render: (item) => esc(item.display_order ?? 0) }
    ]
  });

  ROUTES.certificates = genericResource({
    title: "Certificates",
    singular: "certificate",
    description: "Credentials with issuer verification links.",
    endpoint: "/admin/certificates",
    fields: certificateFields,
    formOptions: certificateFormOptions,
    prepareItem: (item) => ({ category_id: item.category?.id ?? null }),
    filters: [
      { key: "status", label: "Statuses", options: STATUS_OPTIONS },
      { key: "featured", label: "Featured state", options: [{ value: "true", label: "Featured" }, { value: "false", label: "Not featured" }] }
    ],
    columns: [
      { label: "Certificate", render: (item) => `<div class="cell-title">${esc(item.title)}</div><div class="cell-sub">${esc(item.issuer)}</div>` },
      { label: "Issued", render: (item) => `<span class="cell-nowrap">${esc(item.issue_date || "—")}</span>` },
      { label: "Status", render: (item) => statusBadge(item.status) },
      { label: "Featured", render: (item) => boolBadge(item.featured, ["Yes", "—"]) },
      { label: "Verify", render: (item) => (item.verification_url ? `<a class="text-link" href="${esc(item.verification_url)}" target="_blank" rel="noopener">Open ↗</a>` : "—") }
    ]
  });

  ROUTES.platforms = genericResource({
    title: "Lab Platforms",
    singular: "platform",
    description: "Manage learning/training platforms. Custom platforms can be added without code changes.",
    endpoint: "/admin/hands-on-lab-platforms",
    fields: platformFields,
    filters: [
      { key: "is_active", label: "Status", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }] }
    ],
    columns: [
      { label: "Platform", render: (item) => `<div class="cell-title">${esc(item.name)}</div><div class="cell-sub">${esc(item.website_url || "")}</div>` },
      { label: "Labs", render: (item) => esc(item.lab_count ?? 0) },
      { label: "Active", render: (item) => boolBadge(item.is_active, ["Active", "Inactive"], "success") },
      { label: "Order", render: (item) => esc(item.display_order ?? 0) }
    ]
  });

  function labImagesExtraBody(item) {
    const items = labImagesItems(item);
    const version = item?.updated_at || "";
    return `<div class="form-field full project-media">
      <label class="project-media-title">Lab images</label>
      <div class="project-media-gallery" id="lab-images-gallery">${labImagesGalleryHtml(items, version, item?.name)}</div>
      <div class="project-media-upload-row">
        <div class="project-media-file-wrap">
          <input type="file" id="lab-images" class="project-media-file" multiple accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" aria-label="Choose lab images" ${canWrite() ? "" : "disabled"} />
          <button class="btn btn-ghost btn-sm" type="button" id="lab-images-choose" tabindex="-1" ${canWrite() ? "" : "disabled"}>Choose images</button>
        </div>
        <span class="project-media-selected" id="lab-images-selected">No images selected</span>
        <button class="btn btn-primary btn-sm" type="button" id="lab-images-upload" disabled>Upload images</button>
      </div>
      <div class="project-media-progress" id="lab-images-progress" hidden aria-hidden="true"><span id="lab-images-progress-bar"></span></div>
      <span class="project-media-status" id="lab-images-status" role="status" aria-live="polite">JPG, PNG or WebP · 5 MB per image</span>
    </div>`;
  }

  function labImagesOnFormReady(form, item) {
    const state = {
      labId: item?.id || null,
      version: item?.updated_at || "",
      items: labImagesItems(item),
      pendingImages: []
    };
    form._labImages = state;
    const gallery = form.querySelector("#lab-images-gallery");
    const imageInput = form.querySelector("#lab-images");
    const imageChoose = form.querySelector("#lab-images-choose");
    const imageUpload = form.querySelector("#lab-images-upload");
    const imageSelected = form.querySelector("#lab-images-selected");
    const imageStatus = form.querySelector("#lab-images-status");
    const imageProgress = form.querySelector("#lab-images-progress");
    const imageProgressBar = form.querySelector("#lab-images-progress-bar");

    function setStatus(message, tone) {
      imageStatus.textContent = message;
      imageStatus.className = `project-media-status${tone ? ` ${tone}` : ""}`;
    }

    function setProgress(percent, visible = true) {
      imageProgress.hidden = !visible;
      imageProgress.setAttribute("aria-hidden", visible ? "false" : "true");
      imageProgressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }

    function paint() {
      gallery.innerHTML = labImagesGalleryHtml(state.items, state.version, item?.name);
    }

    function applyLabResponse(data) {
      const lab = data?.lab || data;
      if (lab && Array.isArray(lab.images)) {
        state.items = labImagesItems(lab);
        state.version = lab.updated_at || state.version;
      }
      paint();
    }

    function clearPendingImages() {
      state.pendingImages = [];
      imageInput.value = "";
      imageSelected.textContent = "No images selected";
      imageUpload.disabled = true;
    }

    state.uploadImages = async function uploadImages(labId = state.labId) {
      const files = state.pendingImages.slice();
      if (!files.length) return;
      const error = files.map((file) => labImageValidationError(file)).find(Boolean);
      if (error) {
        setStatus(error, "error");
        throw new Error(error);
      }
      if (!labId) throw new Error("Save the lab before uploading images.");
      imageUpload.disabled = true;
      setProgress(0);
      setStatus(`Uploading ${files.length} image${files.length === 1 ? "" : "s"}… 0%`, "");
      const formData = new FormData();
      files.forEach((file) => formData.append("files", file));
      const result = await api.upload(`/admin/hands-on-labs/${labId}/images`, formData, {
        auth: true,
        onProgress: (percent) => {
          setProgress(percent);
          setStatus(`Uploading ${files.length} image${files.length === 1 ? "" : "s"}… ${percent}%`, "");
        }
      });
      clearPendingImages();
      applyLabResponse(result.data);
      setStatus(`Uploaded ${files.length} image${files.length === 1 ? "" : "s"} to this lab.`, "success");
      setProgress(100);
      setTimeout(() => setProgress(0, false), 700);
    };

    imageChoose.addEventListener("click", () => imageInput.click());

    imageInput.addEventListener("change", () => {
      const files = Array.from(imageInput.files || []);
      setProgress(0, false);
      const error = files.map((file) => labImageValidationError(file)).find(Boolean);
      if (error) {
        state.pendingImages = [];
        imageInput.value = "";
        imageSelected.textContent = "No images selected";
        imageUpload.disabled = true;
        imageInput.setAttribute("aria-invalid", "true");
        setStatus(error, "error");
        return;
      }
      imageInput.removeAttribute("aria-invalid");
      state.pendingImages = files;
      imageSelected.textContent = files.length ? files.map((file) => file.name).join(", ") : "No images selected";
      if (files.length && state.labId && canWrite()) {
        imageUpload.disabled = false;
        setStatus("Ready to upload images to this lab.", "");
      } else {
        imageUpload.disabled = true;
        setStatus(files.length ? "Ready to upload. Save the lab to publish these images." : "JPG, PNG or WebP · 5 MB per image", "");
      }
    });

    imageUpload.addEventListener("click", async () => {
      try {
        await state.uploadImages();
      } catch (error) {
        setProgress(0, false);
        setStatus(error.message || "Image upload failed", "error");
      }
    });

    gallery.addEventListener("click", async (event) => {
      const primaryButton = event.target.closest("[data-lab-image-primary]");
      if (primaryButton) {
        if (!state.labId) return;
        primaryButton.disabled = true;
        setStatus("Updating cover image…", "");
        try {
          const result = await api.put(`/admin/hands-on-labs/images/${primaryButton.dataset.labImagePrimary}/primary`, {});
          applyLabResponse(result.data);
          setStatus("Cover image updated for this lab.", "success");
        } catch (error) {
          paint();
          setStatus(error.message || "Could not update cover image", "error");
        }
        return;
      }
      const removeButton = event.target.closest("[data-lab-image-remove]");
      if (removeButton) {
        if (!state.labId) return;
        removeButton.disabled = true;
        setStatus("Removing image…", "");
        try {
          const result = await api.del(`/admin/hands-on-labs/images/${removeButton.dataset.labImageRemove}`);
          applyLabResponse(result.data);
          setStatus("Image removed from this lab.", "success");
        } catch (error) {
          paint();
          setStatus(error.message || "Could not remove image", "error");
        }
      }
    });
  }

  const labImagesFormOptions = {
    extraBody: labImagesExtraBody,
    onFormReady: labImagesOnFormReady,
  };

  ROUTES.labs = genericResource({
    title: "Hands-on Labs",
    singular: "lab",
    description: "Track completed practical labs across training platforms.",
    endpoint: "/admin/hands-on-labs",
    fields: labFields,
    formOptions: labImagesFormOptions,
    filters: [
      { key: "platform", label: "Platform", options: [] },
      { key: "difficulty", label: "Difficulty", options: [{ value: "beginner", label: "Beginner" }, { value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" }] },
      { key: "status", label: "Status", options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }] },
      { key: "featured", label: "Featured", options: [{ value: "true", label: "Featured" }, { value: "false", label: "Not featured" }] }
    ],
    columns: [
      { label: "Lab", render: (item) => `<div class="cell-title">${esc(item.name)}</div><div class="cell-sub">${esc(item.platform?.name || item.platform_id || "—")}</div>` },
      { label: "Category", render: (item) => esc(item.category || "—") },
      { label: "Difficulty", render: (item) => statusBadge(item.difficulty) },
      { label: "Status", render: (item) => statusBadge(item.status) },
      { label: "Featured", render: (item) => boolBadge(item.featured, ["Yes", "—"]) }
    ]
  });

  ROUTES.testimonials = genericResource({
    title: "Testimonials",
    singular: "testimonial",
    description: "Only publish approved, attributable feedback.",
    endpoint: "/admin/testimonials",
    fields: testimonialFields,
    filters: [{ key: "approved", label: "Approval", options: [{ value: "true", label: "Approved" }, { value: "false", label: "Pending" }] }],
    columns: [
      { label: "Author", render: (item) => `<div class="cell-title">${esc(item.author_name)}</div><div class="cell-sub">${esc(item.organization || item.author_role || "")}</div>` },
      { label: "Rating", render: (item) => (item.rating ? `${esc(item.rating)} / 5` : "—") },
      { label: "Approved", render: (item) => boolBadge(item.is_approved, ["Approved", "Pending"], "success") },
      { label: "Featured", render: (item) => boolBadge(item.is_featured, ["Yes", "—"]) },
      { label: "Received", render: (item) => `<span class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</span>` }
    ]
  });

  ROUTES.achievements = genericResource({
    title: "Achievements",
    singular: "achievement",
    description: "Awards, recognition and milestones. Publish only verified entries.",
    endpoint: "/admin/achievements",
    fields: achievementFields,
    columns: [
      { label: "Achievement", render: (item) => `<div class="cell-title">${esc(item.title)}</div><div class="cell-sub">${esc(item.issuer || item.category || "")}</div>` },
      { label: "Date", render: (item) => esc(item.date || "—") },
      { label: "Featured", render: (item) => boolBadge(item.is_featured, ["Yes", "—"]) },
      { label: "Visible", render: (item) => boolBadge(item.is_visible, ["Visible", "Hidden"], "success") }
    ]
  });

  ROUTES.taxonomy = async function taxonomy() {
    const tabs = [
      ["blog-categories", "Blog categories", "/admin/blog-categories", "Posts can be filed under a category."],
      ["blog-tags", "Blog tags", "/admin/blog-tags", "Tags are created automatically when publishing a post."],
      ["project-categories", "Project categories", "/admin/project-categories", "Group case studies by discipline."],
      ["certificate-categories", "Certificate categories", "/admin/certificate-categories", "Group credentials by issuer type."]
    ];
    view.innerHTML = `
      <div class="view-head"><div><h1>Categories & tags</h1><p>Taxonomy shared across public content.</p></div></div>
      <div class="panel">
        <div class="filter-bar" id="taxonomy-tabs">
          ${tabs.map(([key, label], index) => `<button class="btn ${index === 0 ? "btn-primary" : "btn-ghost"} btn-sm" type="button" data-tab="${key}">${esc(label)}</button>`).join("")}
        </div>
        <div id="taxonomy-panel"></div>
      </div>`;
    const panel = $("#taxonomy-panel");
    async function loadTab(key) {
      const tab = tabs.find((entry) => entry[0] === key);
      if (!tab) return;
      $$("[data-tab]").forEach((button) => {
        const active = button.dataset.tab === key;
        button.className = `btn ${active ? "btn-primary" : "btn-ghost"} btn-sm`;
      });
      panel.innerHTML = `<div class="empty"><strong>Loading…</strong></div>`;
      try {
        const result = await api.get(tab[2] + "?per_page=100");
        const items = result.data || [];
        panel.innerHTML = `
          <div class="filter-bar"><span class="note">${esc(tab[3])}</span><span class="result-count">${items.length} records</span>${canWrite() ? `<button class="btn btn-primary btn-sm" type="button" id="taxonomy-new">+ New</button>` : ""}</div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Name</th><th>Slug</th><th>Description</th><th style="text-align:right">Actions</th></tr></thead>
              <tbody>
                ${
                  items.length
                    ? items
                        .map(
                          (item) => `<tr><td class="cell-title">${esc(item.name)}</td><td class="mono">${esc(item.slug)}</td><td>${esc(truncate(item.description || "—", 70))}</td>
                          <td><div class="row-actions">
                            ${canWrite() ? `<button type="button" data-edit="${item.id}">Edit</button>` : ""}
                            ${canWrite() ? `<button type="button" class="danger" data-delete="${item.id}">Delete</button>` : ""}
                          </div></td></tr>`
                        )
                        .join("")
                    : `<tr><td colspan="4"><div class="empty"><strong>No records</strong>Add the first one.</div></td></tr>`
                }
              </tbody>
            </table>
          </div>`;
        const fields = [
          { name: "name", label: "Name", full: true },
          { name: "description", label: "Description", type: "textarea", full: true, rows: 2 }
        ];
        if (key === "project-categories") fields.push({ name: "display_order", label: "Display order", type: "number", min: 0 });
        $("#taxonomy-new")?.addEventListener("click", () =>
          resourceForm({ title: "New record", endpoint: tab[2], fields, after: () => loadTab(key) })
        );
        panel.querySelectorAll("[data-edit]").forEach((button) =>
          button.addEventListener("click", () => {
            const item = items.find((entry) => String(entry.id) === button.dataset.edit);
            resourceForm({ title: "Edit record", endpoint: tab[2], fields, item, after: () => loadTab(key) });
          })
        );
        panel.querySelectorAll("[data-delete]").forEach((button) =>
          button.addEventListener("click", async () => {
            const item = items.find((entry) => String(entry.id) === button.dataset.delete);
            if (!(await confirmAction(`Delete “${item?.name || "record"}”?`))) return;
            try {
              await api.del(`${tab[2]}/${button.dataset.delete}`);
              toast("Deleted", "success");
              loadTab(key);
            } catch (error) {
              toast(error.message || "Delete failed", "error");
            }
          })
        );
      } catch (error) {
        panel.innerHTML = `<div class="empty"><strong>Could not load taxonomy</strong>${esc(error.message)}</div>`;
      }
    }
    $("#taxonomy-tabs").addEventListener("click", (event) => {
      const button = event.target.closest("[data-tab]");
      if (button) loadTab(button.dataset.tab);
    });
    loadTab("blog-categories");
  };

  /* ---------------------------------------------------------------- messages */
  ROUTES.messages = async function messages() {
    const state = { page: 1, q: "", status: "" };
    view.innerHTML = `
      <div class="view-head"><div><h1>Messages</h1><p>Contact form submissions. Reply externally, then mark the status.</p></div></div>
      <div class="panel">
        <div class="filter-bar">
          <div class="search-field">⌕ <input type="search" id="message-search" placeholder="Search name, email, subject…" /></div>
          <select class="select" id="message-status">
            <option value="">All statuses</option>
            ${["new", "read", "in_progress", "replied", "archived"].map((status) => `<option value="${status}">${status.replace("_", " ")}</option>`).join("")}
          </select>
          <span class="result-count" id="message-count"></span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>From</th><th>Subject</th><th>Status</th><th>Received</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody id="message-body"><tr><td colspan="5"><div class="empty"><strong>Loading…</strong></div></td></tr></tbody>
          </table>
        </div>
        <div class="pagination" id="message-pagination"></div>
      </div>`;
    const body = $("#message-body");
    async function load() {
      body.innerHTML = `<tr><td colspan="5"><div class="empty"><strong>Loading…</strong></div></td></tr>`;
      try {
        const result = await api.get("/admin/messages" + qs({ page: state.page, q: state.q, status: state.status }));
        const items = result.data || [];
        const meta = result.meta || {};
        $("#message-count").textContent = `${meta.total ?? items.length} messages`;
        if (!items.length) {
          body.innerHTML = `<tr><td colspan="5"><div class="empty"><strong>No messages</strong>Submissions from the public contact form appear here.</div></td></tr>`;
        } else {
          body.innerHTML = items
            .map(
              (item) => `<tr data-id="${item.id}">
                <td><div class="cell-title">${esc(item.name)}</div><div class="cell-sub">${esc(item.email)}</div></td>
                <td><div class="cell-title">${esc(item.subject)}</div><div class="cell-sub">${esc(truncate(item.message, 80))}</div></td>
                <td>${statusBadge(item.status)}</td>
                <td class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</td>
                <td><div class="row-actions"><button type="button" data-action="view" data-id="${item.id}">Open</button>${canWrite() ? `<button type="button" class="danger" data-action="delete" data-id="${item.id}">Delete</button>` : ""}</div></td>
              </tr>`
            )
            .join("");
          body._items = items;
        }
        $("#message-pagination").innerHTML = meta.pages
          ? `<span>Page ${meta.page} of ${meta.pages}</span><div class="pagination-actions">
              <button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page - 1}" ${meta.has_prev ? "" : "disabled"}>Previous</button>
              <button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page + 1}" ${meta.has_next ? "" : "disabled"}>Next</button>
            </div>`
          : "";
      } catch (error) {
        body.innerHTML = `<tr><td colspan="5"><div class="empty"><strong>Could not load messages</strong>${esc(error.message)}</div></td></tr>`;
      }
    }
    let timer = null;
    $("#message-search").addEventListener("input", (event) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.q = event.target.value.trim();
        state.page = 1;
        load();
      }, 280);
    });
    $("#message-status").addEventListener("change", (event) => {
      state.status = event.target.value;
      state.page = 1;
      load();
    });
    $("#message-pagination").addEventListener("click", (event) => {
      const button = event.target.closest("[data-page]");
      if (!button || button.disabled) return;
      state.page = Number(button.dataset.page);
      load();
    });
    body.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const item = (body._items || []).find((entry) => String(entry.id) === button.dataset.id);
      if (!item) return;
      if (button.dataset.action === "delete") {
        if (!(await confirmAction(`Delete the message from ${item.name}?`))) return;
        try {
          await api.del(`/admin/messages/${item.id}`);
          toast("Message deleted", "success");
          load();
        } catch (error) {
          toast(error.message || "Delete failed", "error");
        }
        return;
      }
      openModal({
        title: item.subject,
        wide: true,
        submitLabel: "Update message",
        body: `
          <dl class="kv" style="margin-bottom:1rem">
            <dt>From</dt><dd>${esc(item.name)} · <a class="text-link" href="mailto:${esc(item.email)}">${esc(item.email)}</a>${item.phone ? ` · ${esc(item.phone)}` : ""}</dd>
            <dt>Received</dt><dd>${esc(fmtDateShort(item.created_at))}</dd>
            <dt>Status</dt><dd>${statusBadge(item.status)}</dd>
          </dl>
          <div class="panel" style="margin-bottom:1rem"><div class="panel-body"><p style="white-space:pre-wrap;margin:0">${esc(item.message)}</p></div></div>
          <div class="field-grid">
            <div class="form-field"><label>Status</label><select name="status">${["new", "read", "in_progress", "replied", "archived"].map((status) => `<option value="${status}" ${status === item.status ? "selected" : ""}>${status.replace("_", " ")}</option>`).join("")}</select></div>
            <div class="form-field full"><label>Admin notes</label><textarea name="admin_notes" rows="3">${esc(item.admin_notes || "")}</textarea></div>
          </div>
          <p class="note" style="margin-top:0.7rem">Tip: open your mail client with the address above to reply, then set the status to “replied”.</p>`,
        onSubmit: async (form) => {
          await api.put(`/admin/messages/${item.id}`, {
            status: form.elements.status.value,
            admin_notes: form.elements.admin_notes.value || null
          });
          toast("Message updated", "success");
          load();
        }
      });
      const mailLink = document.createElement("a");
      mailLink.href = `mailto:${item.email}?subject=${encodeURIComponent(`Re: ${item.subject}`)}`;
      mailLink.textContent = "Reply by email";
      mailLink.className = "btn btn-ghost btn-sm";
      mailLink.style.marginRight = "auto";
      $("#modal-form .modal-foot")?.prepend(mailLink);
    });
    load();
  };

  /* ---------------------------------------------------------------- newsletter */
  ROUTES.newsletter = async function newsletter() {
    const state = { page: 1, q: "", status: "" };
    view.innerHTML = `
      <div class="view-head"><div><h1>Newsletter</h1><p>Consented subscribers. Remove addresses on request.</p></div></div>
      <div class="panel">
        <div class="filter-bar">
          <div class="search-field">⌕ <input type="search" id="newsletter-search" placeholder="Search email…" /></div>
          <select class="select" id="newsletter-status"><option value="">All statuses</option>${["confirmed", "pending", "unsubscribed"].map((status) => `<option value="${status}">${status}</option>`).join("")}</select>
          <span class="result-count" id="newsletter-count"></span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Email</th><th>Name</th><th>Status</th><th>Source</th><th>Joined</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody id="newsletter-body"><tr><td colspan="6"><div class="empty"><strong>Loading…</strong></div></td></tr></tbody>
          </table>
        </div>
        <div class="pagination" id="newsletter-pagination"></div>
      </div>`;
    const body = $("#newsletter-body");
    async function load() {
      try {
        const result = await api.get("/admin/newsletter" + qs({ page: state.page, q: state.q, status: state.status }));
        const items = result.data || [];
        const meta = result.meta || {};
        $("#newsletter-count").textContent = `${meta.total ?? items.length} subscribers`;
        if (!items.length) {
          body.innerHTML = `<tr><td colspan="6"><div class="empty"><strong>No subscribers</strong>Sign-ups appear here.</div></td></tr>`;
        } else {
          body.innerHTML = items
            .map(
              (item) => `<tr><td class="cell-title">${esc(item.email)}</td><td>${esc(item.name || "—")}</td><td>${statusBadge(item.status)}</td><td>${esc(item.source || "—")}</td><td class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</td>
                <td><div class="row-actions">${canWrite() ? `<button type="button" data-action="toggle" data-id="${item.id}" data-status="${item.status === "confirmed" ? "unsubscribed" : "confirmed"}">${item.status === "confirmed" ? "Unsubscribe" : "Confirm"}</button><button type="button" class="danger" data-action="delete" data-id="${item.id}">Delete</button>` : ""}</div></td></tr>`
            )
            .join("");
          body._items = items;
        }
        $("#newsletter-pagination").innerHTML = meta.pages
          ? `<span>Page ${meta.page} of ${meta.pages}</span><div class="pagination-actions"><button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page - 1}" ${meta.has_prev ? "" : "disabled"}>Previous</button><button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page + 1}" ${meta.has_next ? "" : "disabled"}>Next</button></div>`
          : "";
      } catch (error) {
        body.innerHTML = `<tr><td colspan="6"><div class="empty"><strong>Could not load subscribers</strong>${esc(error.message)}</div></td></tr>`;
      }
    }
    let timer = null;
    $("#newsletter-search").addEventListener("input", (event) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.q = event.target.value.trim();
        state.page = 1;
        load();
      }, 280);
    });
    $("#newsletter-status").addEventListener("change", (event) => {
      state.status = event.target.value;
      state.page = 1;
      load();
    });
    $("#newsletter-pagination").addEventListener("click", (event) => {
      const button = event.target.closest("[data-page]");
      if (!button || button.disabled) return;
      state.page = Number(button.dataset.page);
      load();
    });
    body.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const item = (body._items || []).find((entry) => String(entry.id) === button.dataset.id);
      if (!item) return;
      try {
        if (button.dataset.action === "toggle") {
          await api.put(`/admin/newsletter/${item.id}`, { status: button.dataset.status });
          toast("Subscriber updated", "success");
          load();
        } else if (button.dataset.action === "delete") {
          if (!(await confirmAction(`Remove ${item.email} from the newsletter?`))) return;
          await api.del(`/admin/newsletter/${item.id}`);
          toast("Subscriber removed", "success");
          load();
        }
      } catch (error) {
        toast(error.message || "Request failed", "error");
      }
    });
    load();
  };

  /* ---------------------------------------------------------------- users */
  ROUTES.users = async function users() {
    if (!canAdmin()) {
      view.innerHTML = `<div class="empty"><strong>Administrator access required</strong>Your role cannot manage admin accounts.</div>`;
      return;
    }
    view.innerHTML = `<div class="empty"><strong>Loading users…</strong></div>`;
    const result = await api.get("/admin/users");
    const items = result.data || [];
    const roleFields = [
      { name: "name", label: "Name", full: true },
      { name: "email", label: "Email", type: "email", full: true },
      { name: "role", label: "Role", type: "select", options: [{ value: "admin", label: "Admin" }, { value: "editor", label: "Editor" }, { value: "viewer", label: "Viewer" }], allowEmpty: false },
      { name: "password", label: "Password", type: "password", hint: "Minimum 8 characters. Leave blank when editing to keep the current password." },
      { name: "is_active", label: "Account active", type: "checkbox", default: true }
    ];
    view.innerHTML = `
      <div class="view-head"><div><h1>Users</h1><p>Admin, editor and viewer accounts. Roles are enforced by the API.</p></div>
        <div class="view-actions"><button class="btn btn-primary btn-sm" type="button" id="new-user">+ New user</button></div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Last login</th><th>Created</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody>
              ${items
                .map(
                  (user) => `<tr>
                    <td><div class="cell-title">${esc(user.name)}</div><div class="cell-sub">${esc(user.email)}</div></td>
                    <td>${badge(user.role, user.role === "admin" ? "info" : user.role === "editor" ? "success" : "muted")}</td>
                    <td>${boolBadge(user.is_active, ["Active", "Disabled"], "success")}</td>
                    <td class="cell-nowrap">${esc(user.last_login_at ? fmtDateShort(user.last_login_at) : "Never")}</td>
                    <td class="cell-nowrap">${esc(fmtDateShort(user.created_at))}</td>
                    <td><div class="row-actions">
                      <button type="button" data-action="edit" data-id="${user.id}">Edit</button>
                      ${user.id === currentUser.id ? "" : `<button type="button" class="danger" data-action="delete" data-id="${user.id}">Delete</button>`}
                    </div></td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
    $("#new-user").addEventListener("click", () =>
      resourceForm({ title: "New user", endpoint: "/admin/users", fields: roleFields, after: users })
    );
    view.querySelector("tbody").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const user = items.find((entry) => String(entry.id) === button.dataset.id);
      if (!user) return;
      if (button.dataset.action === "edit") {
        const fields = roleFields.map((field) => (field.name === "password" ? { ...field, hint: "Leave blank to keep the current password." } : field));
        openModal({
          title: `Edit ${user.name}`,
          body: fieldsHtml(fields, user),
          submitLabel: "Save user",
          onSubmit: async (form) => {
            const payload = collectFields(fields, form);
            if (!payload.password) delete payload.password;
            await api.put(`/admin/users/${user.id}`, payload);
            toast("User updated", "success");
            users();
          }
        });
      } else if (button.dataset.action === "delete") {
        if (!(await confirmAction(`Delete the admin account for ${user.email}?`))) return;
        try {
          await api.del(`/admin/users/${user.id}`);
          toast("User deleted", "success");
          users();
        } catch (error) {
          toast(error.message || "Delete failed", "error");
        }
      }
    });
  };

  /* ---------------------------------------------------------------- media */
  ROUTES.media = async function media() {
    const state = { page: 1, kind: "" };
    view.innerHTML = `
      <div class="view-head"><div><h1>Media library</h1><p>Images and documents stored by the platform.</p></div></div>
      <div class="split">
        <div class="panel">
          <div class="filter-bar">
            <select class="select" id="media-kind"><option value="">All files</option><option value="image">Images</option><option value="document">Documents</option></select>
            <span class="result-count" id="media-count"></span>
          </div>
          <div class="panel-body" id="media-list"><div class="empty"><strong>Loading…</strong></div></div>
          <div class="pagination" id="media-pagination"></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Upload</h2><span class="note">Max 25 MB</span></div>
          <div class="panel-body">
            <form id="media-form" class="inline-form">
              <div class="form-field"><label>File</label><input type="file" name="file" required /></div>
              <div class="form-field"><label>Kind</label><select name="kind"><option value="image">Image</option><option value="document">Document (PDF)</option></select></div>
              <button class="btn btn-primary btn-sm" type="submit" ${canWrite() ? "" : "disabled"}>Upload file</button>
            </form>
            <p class="note" style="margin-top:0.8rem">Uploaded files are served from the API origin. Copy the URL into profile fields, project images or certificate records.</p>
          </div>
        </div>
      </div>`;
    const list = $("#media-list");
    async function load() {
      try {
        const result = await api.get("/admin/media" + qs({ page: state.page, kind: state.kind }));
        const items = result.data || [];
        const meta = result.meta || {};
        $("#media-count").textContent = `${meta.total ?? items.length} files`;
        list.innerHTML = items.length
          ? `<div class="media-grid">${items
              .map(
                (item) => `<div class="media-card">
                  <div class="media-thumb">${item.kind === "image" ? `<img src="${esc(assetUrl(item.url))}" alt="${esc(item.original_filename)}" loading="lazy" />` : `<span>${esc((item.mime_type || "file").split("/").pop())}</span>`}</div>
                  <div class="media-info"><strong title="${esc(item.original_filename)}">${esc(item.original_filename)}</strong><span>${esc(bytes(item.size_bytes))} · ${esc(item.kind)}</span>
                    <div class="media-actions">
                      <button type="button" data-copy="${esc(assetUrl(item.url))}">Copy URL</button>
                      <a href="${esc(assetUrl(item.url))}" target="_blank" rel="noopener">Open</a>
                      ${canWrite() ? `<button type="button" data-delete="${item.id}">Delete</button>` : ""}
                    </div>
                  </div>
                </div>`
              )
              .join("")}</div>`
          : `<div class="empty"><strong>No media yet</strong>Upload images or PDFs to use across the portfolio.</div>`;
        $("#media-pagination").innerHTML = meta.pages
          ? `<span>Page ${meta.page} of ${meta.pages}</span><div class="pagination-actions"><button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page - 1}" ${meta.has_prev ? "" : "disabled"}>Previous</button><button class="btn btn-ghost btn-sm" type="button" data-page="${meta.page + 1}" ${meta.has_next ? "" : "disabled"}>Next</button></div>`
          : "";
      } catch (error) {
        list.innerHTML = `<div class="empty"><strong>Could not load media</strong>${esc(error.message)}</div>`;
      }
    }
    $("#media-kind").addEventListener("change", (event) => {
      state.kind = event.target.value;
      state.page = 1;
      load();
    });
    $("#media-pagination").addEventListener("click", (event) => {
      const button = event.target.closest("[data-page]");
      if (!button || button.disabled) return;
      state.page = Number(button.dataset.page);
      load();
    });
    list.addEventListener("click", async (event) => {
      const copy = event.target.closest("[data-copy]");
      if (copy) {
        try {
          await navigator.clipboard.writeText(copy.dataset.copy);
          toast("URL copied", "success");
        } catch (_error) {
          window.prompt("Copy this URL", copy.dataset.copy);
        }
        return;
      }
      const del = event.target.closest("[data-delete]");
      if (del) {
        if (!(await confirmAction("Delete this media file? Content referencing it will break."))) return;
        try {
          await api.del(`/admin/media/${del.dataset.delete}`);
          toast("Media deleted", "success");
          load();
        } catch (error) {
          toast(error.message || "Delete failed", "error");
        }
      }
    });
    $("#media-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.target;
      const formData = new FormData(form);
      const button = form.querySelector("button[type='submit']");
      button.disabled = true;
      try {
        await api.post("/admin/media", formData, { formData: true });
        toast("File uploaded", "success");
        form.reset();
        load();
      } catch (error) {
        toast(error.message || "Upload failed", "error");
      } finally {
        button.disabled = false;
      }
    });
    load();
  };

  /* ---------------------------------------------------------------- resumes */
  ROUTES.resumes = async function resumes() {
    view.innerHTML = `<div class="empty"><strong>Loading resumes…</strong></div>`;
    const result = await api.get("/admin/resumes");
    const items = result.data || [];
    view.innerHTML = `
      <div class="view-head"><div><h1>Resumes</h1><p>Published CV versions. The default active version powers the download button.</p></div></div>
      <div class="split">
        <div class="panel">
          <div class="panel-head"><h2>Versions</h2><span class="note">${items.length} total</span></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Label</th><th>Role family</th><th>Status</th><th>Downloads</th><th style="text-align:right">Actions</th></tr></thead>
              <tbody>
                ${items.length
                  ? items
                      .map(
                        (item) => `<tr><td><div class="cell-title">${esc(item.label)}</div><div class="cell-sub">${esc(bytes(item.size_bytes))} · ${esc(item.mime_type || "PDF")}</div></td>
                        <td>${esc(item.role_family || "—")}</td>
                        <td>${boolBadge(item.is_default, ["Default", "—"], "success")} ${boolBadge(item.is_active, ["Active", "Inactive"], "success")}</td>
                        <td>${esc(item.download_count ?? 0)}</td>
                        <td><div class="row-actions">
                          <a href="${esc(assetUrl(item.file_url))}" target="_blank" rel="noopener">Open</a>
                          ${canWrite() && !item.is_default ? `<button type="button" data-default="${item.id}">Make default</button>` : ""}
                          ${canWrite() ? `<button type="button" class="danger" data-delete="${item.id}">Delete</button>` : ""}
                        </div></td></tr>`
                      )
                      .join("")
                  : `<tr><td colspan="5"><div class="empty"><strong>No resumes published</strong>Upload a PDF to enable the public CV download.</div></td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Upload version</h2></div>
          <div class="panel-body">
            <form id="resume-form" class="inline-form">
              <div class="form-field"><label>Label</label><input name="label" placeholder="AI/ML resume" required /></div>
              <div class="form-field"><label>Role family</label><input name="role_family" placeholder="AI/ML, Data Science…" /></div>
              <div class="form-field"><label>PDF file</label><input type="file" name="file" accept="application/pdf" required /></div>
              <div class="form-field"><label>Notes</label><textarea name="notes" rows="2"></textarea></div>
              <div class="form-field checkbox-row"><input type="checkbox" id="resume-default" name="is_default" /><label for="resume-default">Set as default</label></div>
              <div class="form-field checkbox-row"><input type="checkbox" id="resume-active" name="is_active" checked /><label for="resume-active">Active</label></div>
              <button class="btn btn-primary btn-sm" type="submit" ${canWrite() ? "" : "disabled"}>Upload resume</button>
            </form>
          </div>
        </div>
      </div>`;
    view.onclick = async (event) => {
      const makeDefault = event.target.closest("[data-default]");
      if (makeDefault) {
        try {
          await api.put(`/admin/resumes/${makeDefault.dataset.default}`, { is_default: true });
          toast("Default resume updated", "success");
          ROUTES.resumes();
        } catch (error) {
          toast(error.message || "Update failed", "error");
        }
        return;
      }
      const del = event.target.closest("[data-delete]");
      if (del) {
        if (!(await confirmAction("Delete this resume version?"))) return;
        try {
          await api.del(`/admin/resumes/${del.dataset.delete}`);
          toast("Resume deleted", "success");
          ROUTES.resumes();
        } catch (error) {
          toast(error.message || "Delete failed", "error");
        }
      }
    };
    $("#resume-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.target;
      const formData = new FormData(form);
      formData.set("is_default", form.elements.is_default.checked ? "true" : "false");
      formData.set("is_active", form.elements.is_active.checked ? "true" : "false");
      formData.delete("notes");
      if (form.elements.notes.value) formData.set("notes", form.elements.notes.value);
      try {
        await api.post("/admin/resumes", formData, { formData: true });
        toast("Resume uploaded", "success");
        ROUTES.resumes();
      } catch (error) {
        toast(error.message || "Upload failed", "error");
      }
    });
  };

  /* ---------------------------------------------------------------- analytics */
  ROUTES.analytics = async function analytics() {
    view.innerHTML = `<div class="empty"><strong>Loading analytics…</strong></div>`;
    const result = await api.get("/admin/dashboard");
    const data = result.data || {};
    const stats = data.stats || {};
    const series = data.daily_series || [];
    const max = Math.max(1, ...series.map((row) => Math.max(row.page_views || 0, row.visitors || 0)));
    const sources = data.traffic_sources || [];
    const sourceMax = Math.max(1, ...sources.map((row) => row.count || 0));
    const popular = data.popular || {};
    view.innerHTML = `
      <div class="view-head"><div><h1>Analytics</h1><p>Privacy-conscious, first-party measurement. No third-party trackers.</p></div>
        <div class="view-actions">
          <button class="btn btn-ghost btn-sm" type="button" id="export-csv">Export CSV</button>
          <a class="btn btn-ghost btn-sm" href="#/dashboard">Overview</a>
        </div>
      </div>
      <div class="stat-grid">
        ${[
          ["Unique visitors", stats.unique_visitors_30d ?? stats.total_visitors ?? 0, "Visitor records"],
          ["Page views", stats.total_page_views || 0, "Last 30 days"],
          ["CV downloads", stats.cv_downloads || 0, "Tracked events"],
          ["GitHub clicks", stats.github_clicks_30d || 0, "Last 30 days"],
          ["Messages", stats.total_contact_messages || 0, `${stats.new_contact_messages || 0} new`],
          ["Published posts", stats.published_blog_posts || 0, `${stats.total_blog_posts || 0} total`]
        ]
          .map(([label, value, meta], index) => `<div class="stat-card ${index < 2 ? "accent" : ""}"><div class="stat-card-label">${esc(label)}</div><div class="stat-card-value">${esc(value)}</div><div class="stat-card-meta">${esc(meta)}</div></div>`)
          .join("")}
      </div>
      <div class="panel" style="margin-bottom:1rem">
        <div class="panel-head"><h2>Daily traffic</h2><div class="legend"><span><i></i>Page views</span></div></div>
        <div class="panel-body">
          ${series.length
            ? `<div class="bars">${series.map((row) => `<div class="bar" style="height:${Math.max(3, Math.round(((row.page_views || 0) / max) * 130))}px" title="${esc(row.date)} · ${row.page_views} views · ${row.visitors} visitors"></div>`).join("")}</div>
               <div class="bar-label"><span>${esc(series[0].date)}</span><span>${esc(series[series.length - 1].date)}</span></div>`
            : `<div class="empty"><strong>No data collected yet</strong>Analytics events appear after visitors browse the public site. Measurement is first-party and aggregated.</div>`}
        </div>
      </div>
      <div class="split">
        <div class="panel">
          <div class="panel-head"><h2>Top content</h2><span class="note">All time, by views</span></div>
          <div class="panel-body">
            ${["projects", "blog_posts", "certificates"]
              .flatMap((key) => (popular[key] || []).map((item) => ({ ...item, type: key.replace("_", " ") })))
              .sort((a, b) => (b.views || 0) - (a.views || 0))
              .slice(0, 8)
              .map(
                (item) => `<div class="source-row"><span class="source-name"><strong>${esc(item.title)}</strong> <span class="note">${esc(item.type)}</span></span><span class="source-value">${item.views || 0} views</span></div>`
              )
              .join("") || `<div class="empty"><strong>No content views yet</strong></div>`}
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Traffic sources</h2><span class="note">Last 30 days</span></div>
          <div class="panel-body">
            ${sources.length
              ? sources.slice(0, 8).map((row) => `<div class="source-row"><span class="source-bar" style="width:${Math.max(4, Math.round((row.count / sourceMax) * 70))}px"></span><span class="source-name">${esc(row.source)}</span><span class="source-value">${row.count}</span></div>`).join("")
              : `<div class="empty"><strong>No referrers yet</strong></div>`}
          </div>
        </div>
      </div>`;
    $("#export-csv").addEventListener("click", () =>
      api.download("/analytics/export.csv", "prabhashadilshani-analytics.csv").catch((error) => toast(error.message || "Export failed", "error"))
    );
  };

  /* ---------------------------------------------------------------- github */
  ROUTES.github = async function github() {
    view.innerHTML = `<div class="empty"><strong>Loading GitHub data…</strong></div>`;
    try {
      const result = await api.get("/admin/github/overview");
      const data = result.data || {};
      const profileEntry = data.profile || {};
      const repoEntry = data.repos || {};
      const profile = profileEntry.profile || {};
      const repos = (repoEntry.repos || []).slice(0, 8);
      view.innerHTML = `
        <div class="view-head"><div><h1>GitHub</h1><p>Public repository data with a short-lived cache.</p></div>
          <div class="view-actions">${canAdmin() ? `<button class="btn btn-ghost btn-sm" type="button" id="github-refresh">Refresh cache</button>` : ""}</div>
        </div>
        <div class="split">
          <div class="panel">
            <div class="panel-head"><h2>${esc(profile.name || profile.login || "GitHub profile")}</h2><span class="note">${profile.public_repos ?? repos.length} public repos</span></div>
            <div class="panel-body">
              <div class="github-head">
                ${profile.avatar_url ? `<img class="avatar-sm" src="${esc(profile.avatar_url)}" alt="" />` : `<span class="avatar-sm text-avatar">GH</span>`}
                <div><strong>@${esc(profile.login || "prabhasha-2001")}</strong><div class="note">${esc(profile.bio || "")}</div></div>
                ${profile.html_url ? `<a class="btn btn-ghost btn-sm" href="${esc(profile.html_url)}" target="_blank" rel="noopener">Open ↗</a>` : ""}
              </div>
              <div class="github-stats"><span><strong>${profile.followers ?? 0}</strong> followers</span><span><strong>${profile.following ?? 0}</strong> following</span><span><strong>${profile.public_repos ?? 0}</strong> repos</span></div>
              <p class="note">${esc(profileEntry.error || repoEntry.error || (profileEntry.cached ? "Served from a short-lived local cache." : "Live data requires GITHUB_TOKEN; cached or fallback data may be shown."))}</p>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><h2>Repositories</h2><span class="note">Latest activity</span></div>
            <div class="panel-body">
              ${repos.length
                ? `<div class="repo-list">${repos.map((repo) => `<a class="repo" href="${esc(repo.html_url || "#")}" target="_blank" rel="noopener"><strong>${esc(repo.name)}</strong><span>${esc(repo.language || "—")} · ★ ${repo.stargazers_count ?? 0}</span></a>`).join("")}</div>`
                : `<div class="empty"><strong>No repositories available</strong>Configure GITHUB_TOKEN to fetch live data.</div>`}
            </div>
          </div>
        </div>`;
      $("#github-refresh")?.addEventListener("click", async () => {
        try {
          await api.post("/admin/github/refresh", {});
          toast("Cache cleared", "success");
          ROUTES.github();
        } catch (error) {
          toast(error.message || "Refresh failed", "error");
        }
      });
    } catch (error) {
      view.innerHTML = `<div class="empty"><strong>GitHub unavailable</strong>${esc(error.message)}</div>`;
    }
  };

  /* ---------------------------------------------------------------- AI */
  ROUTES.ai = async function aiStudio() {
    const statusResult = await api.get("/ai/status");
    const status = statusResult.data || {};
    const kinds = [
      ["project_description", "Project description"],
      ["technical_summary", "Technical summary"],
      ["blog_draft", "Blog draft"],
      ["linkedin_post", "LinkedIn post"],
      ["certificate_description", "Certificate description"],
      ["portfolio_summary", "Portfolio summary"],
      ["resume_summary", "Resume summary"]
    ];
    view.innerHTML = `
      <div class="view-head"><div><h1>AI studio</h1><p>Grounded drafting assistance. Generated text requires human review before publishing.</p></div></div>
      <div class="panel" style="margin-bottom:1rem">
        <div class="panel-head"><h2>Runtime status</h2><a class="text-link" href="#/knowledge">Knowledge base</a></div>
        <div class="panel-body">
          <div class="ai-status">
            <span>LLM: <strong>${status.llm_configured ? esc(status.llm_provider) : "template fallback"}</strong></span>
            <span>Retrieval: <strong>${esc(status.retrieval_backend || "lexical")}</strong></span>
            <span>Documents: <strong>${esc(status.knowledge_documents ?? 0)}</strong> (${esc(status.approved_documents ?? 0)} approved)</span>
            <span>Chunks: <strong>${esc(status.indexed_chunks ?? 0)}</strong></span>
          </div>
          <p class="note" style="margin-top:0.7rem">${esc(status.behavior || "")}</p>
        </div>
      </div>
      <div class="split">
        <div class="panel">
          <div class="panel-head"><h2>Generate content</h2><span class="note">Draft only</span></div>
          <div class="panel-body">
            <form id="generate-form" class="inline-form">
              <div class="form-field"><label>Kind</label><select name="kind">${kinds.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></div>
              <div class="form-field"><label>Prompt</label><textarea name="prompt" rows="4" required placeholder="Describe what to draft using verified portfolio details…"></textarea></div>
              <div class="form-field"><label>Extra context (optional)</label><textarea name="context" rows="2"></textarea></div>
              <button class="btn btn-primary btn-sm" type="submit">Generate draft</button>
            </form>
            <div class="ai-output" id="generate-output" style="margin-top:0.9rem;display:none"></div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Resume / job match</h2><span class="note">Keyword analysis</span></div>
          <div class="panel-body">
            <form id="analyze-form" class="inline-form">
              <div class="form-field"><label>Role family</label><input name="role_family" placeholder="AI/ML Engineer" /></div>
              <div class="form-field"><label>Job description</label><textarea name="job_description" rows="5" required placeholder="Paste the job description…"></textarea></div>
              <button class="btn btn-primary btn-sm" type="submit">Analyze fit</button>
            </form>
            <div class="ai-output" id="analyze-output" style="margin-top:0.9rem;display:none"></div>
          </div>
        </div>
      </div>
      <div class="panel" style="margin-top:1rem">
        <div class="panel-head"><h2>Recent generations</h2><span class="note">Approve before reuse</span></div>
        <div class="panel-body" id="generation-list"><div class="empty"><strong>Loading…</strong></div></div>
      </div>`;

    $("#generate-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.target;
      const output = $("#generate-output");
      try {
        const result = await api.post("/admin/ai/generate", {
          kind: form.elements.kind.value,
          prompt: form.elements.prompt.value,
          context: form.elements.context.value
        });
        output.style.display = "block";
        output.textContent = result.data?.output || "No output returned.";
        toast("Draft generated", "success");
        loadGenerations();
      } catch (error) {
        toast(error.message || "Generation failed", "error");
      }
    });

    $("#analyze-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.target;
      const output = $("#analyze-output");
      try {
        const result = await api.post("/admin/ai/resume/analyze", {
          role_family: form.elements.role_family.value || null,
          job_description: form.elements.job_description.value
        });
        output.style.display = "block";
        output.textContent = result.data?.output || "No output returned.";
        toast("Analysis complete", "success");
        loadGenerations();
      } catch (error) {
        toast(error.message || "Analysis failed", "error");
      }
    });

    async function loadGenerations() {
      const panel = $("#generation-list");
      try {
        const result = await api.get("/admin/ai/generations?per_page=8");
        const items = result.data || [];
        panel.innerHTML = items.length
          ? items
              .map(
                (item) => `<div class="knowledge-row">
                  <div class="knowledge-main"><strong>${esc(item.kind.replace(/_/g, " "))}</strong><span>${esc(truncate(item.prompt, 100))} · ${esc(fmtDateShort(item.created_at))}</span></div>
                  ${statusBadge(item.status)}
                  <div class="row-actions">
                    <button type="button" data-view="${item.id}">View</button>
                    ${canWrite() && item.status === "draft" ? `<button type="button" data-review="approved" data-id="${item.id}">Approve</button><button type="button" class="danger" data-review="rejected" data-id="${item.id}">Reject</button>` : ""}
                  </div>
                </div>`
              )
              .join("")
          : `<div class="empty"><strong>No generations yet</strong>Draft content will appear here.</div>`;
        panel._items = items;
      } catch (error) {
        panel.innerHTML = `<div class="empty"><strong>Could not load generations</strong>${esc(error.message)}</div>`;
      }
    }
    view.onclick = async (event) => {
      const review = event.target.closest("[data-review]");
      if (review) {
        try {
          await api.put(`/admin/ai/generations/${review.dataset.id}/review`, { status: review.dataset.review });
          toast("Review recorded", "success");
          loadGenerations();
        } catch (error) {
          toast(error.message || "Review failed", "error");
        }
        return;
      }
      const viewButton = event.target.closest("[data-view]");
      if (viewButton) {
        const result = await api.get("/admin/ai/generations?per_page=50");
        const item = (result.data || []).find((entry) => String(entry.id) === viewButton.dataset.view);
        if (item) {
          openModal({
            title: item.kind.replace(/_/g, " "),
            wide: true,
            hideSubmit: true,
            body: `<p class="note">Prompt</p><div class="ai-output" style="max-height:120px;margin-bottom:0.8rem">${esc(item.prompt)}</div><p class="note">Output</p><div class="ai-output" style="max-height:360px">${esc(item.output)}</div>`
          });
        }
      }
    };
    loadGenerations();
  };

  ROUTES.knowledge = async function knowledge() {
    view.innerHTML = `<div class="empty"><strong>Loading knowledge base…</strong></div>`;
    const statusResult = await api.get("/ai/status");
    const status = statusResult.data || {};
    view.innerHTML = `
      <div class="view-head"><div><h1>Knowledge base</h1><p>Approved documents ground every AI answer. Upload, review, then approve.</p></div>
        <div class="view-actions">${canAdmin() ? `<button class="btn btn-ghost btn-sm" type="button" id="rebuild-index">Rebuild index</button>` : ""}</div>
      </div>
      <div class="split">
        <div class="panel">
          <div class="panel-head"><h2>Documents</h2><span class="note">${esc(status.knowledge_documents ?? 0)} total · ${esc(status.approved_documents ?? 0)} approved</span></div>
          <div class="panel-body" id="knowledge-list"><div class="empty"><strong>Loading…</strong></div></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Upload document</h2><span class="note">PDF, MD, TXT</span></div>
          <div class="panel-body">
            <form id="knowledge-form" class="inline-form">
              <div class="form-field"><label>Title</label><input name="title" placeholder="Research summary" /></div>
              <div class="form-field"><label>File</label><input type="file" name="file" accept=".pdf,.txt,.md,.markdown" required /></div>
              <button class="btn btn-primary btn-sm" type="submit">Upload & index</button>
            </form>
            <p class="note" style="margin-top:0.8rem">Documents remain unapproved until an administrator reviews them. Only approved content is used for answers.</p>
          </div>
        </div>
      </div>`;
    async function load() {
      const panel = $("#knowledge-list");
      try {
        const result = await api.get("/admin/ai/knowledge?per_page=50");
        const items = result.data || [];
        panel.innerHTML = items.length
          ? items
              .map(
                (item) => `<div class="knowledge-row">
                  <div class="knowledge-main"><strong>${esc(item.title)}</strong><span>${esc(bytes(item.size_bytes))} · ${esc(item.chunk_count)} chunks · ${esc(fmtDateShort(item.created_at))}</span></div>
                  ${statusBadge(item.status)}
                  ${boolBadge(item.is_approved, ["Approved", "Pending"], "success")}
                  <div class="row-actions">
                    ${canAdmin() ? `<button type="button" data-approve="${item.id}" data-value="${item.is_approved ? "false" : "true"}">${item.is_approved ? "Unapprove" : "Approve"}</button>` : ""}
                    ${canWrite() ? `<button type="button" class="danger" data-delete="${item.id}">Delete</button>` : ""}
                  </div>
                </div>`
              )
              .join("")
          : `<div class="empty"><strong>No documents</strong>Upload reference material to ground the assistant.</div>`;
      } catch (error) {
        panel.innerHTML = `<div class="empty"><strong>Could not load documents</strong>${esc(error.message)}</div>`;
      }
    }
    $("#knowledge-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.target;
      const formData = new FormData(form);
      try {
        await api.post("/admin/ai/knowledge", formData, { formData: true });
        toast("Document indexed", "success");
        form.reset();
        load();
      } catch (error) {
        toast(error.message || "Upload failed", "error");
      }
    });
    $("#rebuild-index")?.addEventListener("click", async () => {
      try {
        await api.post("/admin/ai/knowledge/rebuild", {});
        toast("Index rebuilt", "success");
        load();
      } catch (error) {
        toast(error.message || "Rebuild failed", "error");
      }
    });
    view.onclick = async (event) => {
      const approve = event.target.closest("[data-approve]");
      if (approve) {
        try {
          await api.post(`/admin/ai/knowledge/${approve.dataset.approve}/approve`, { is_approved: approve.dataset.value === "true" });
          toast("Approval updated", "success");
          load();
        } catch (error) {
          toast(error.message || "Update failed", "error");
        }
        return;
      }
      const del = event.target.closest("[data-delete]");
      if (del) {
        if (!(await confirmAction("Delete this knowledge document and its chunks?"))) return;
        try {
          await api.del(`/admin/ai/knowledge/${del.dataset.delete}`);
          toast("Document deleted", "success");
          load();
        } catch (error) {
          toast(error.message || "Delete failed", "error");
        }
      }
    };
    load();
  };

  ROUTES.conversations = async function conversations() {
    view.innerHTML = `<div class="empty"><strong>Loading conversations…</strong></div>`;
    const result = await api.get("/admin/ai/conversations?per_page=30");
    const items = result.data || [];
    view.innerHTML = `
      <div class="view-head"><div><h1>Conversations</h1><p>Public assistant sessions. Review what visitors ask and how answers were grounded.</p></div></div>
      <div class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Session</th><th>Channel</th><th>Messages</th><th>Started</th><th>Updated</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody>
              ${items.length
                ? items
                    .map(
                      (item) => `<tr><td><div class="cell-title">${esc(item.title || "Untitled conversation")}</div><div class="cell-sub mono">${esc(item.session_id)}</div></td>
                      <td>${esc(item.channel)}</td><td>${esc(item.message_count ?? 0)}</td>
                      <td class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</td><td class="cell-nowrap">${esc(fmtDateShort(item.updated_at))}</td>
                      <td><div class="row-actions"><button type="button" data-open="${item.id}">Open</button></div></td></tr>`
                    )
                    .join("")
                : `<tr><td colspan="6"><div class="empty"><strong>No conversations yet</strong>Public chat sessions appear here.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;
    view.querySelector("tbody").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-open]");
      if (!button) return;
      try {
        const detail = await api.get(`/admin/ai/conversations/${button.dataset.open}`);
        const data = detail.data || {};
        openModal({
          title: data.title || "Conversation",
          wide: true,
          hideSubmit: true,
          body: `<div style="display:flex;flex-direction:column;gap:0.6rem;max-height:60vh;overflow-y:auto">
            ${(data.messages || [])
              .map(
                (message) => `<div class="chat-bubble ${esc(message.role)}" style="max-width:100%">${esc(message.content)}${(message.sources || []).length ? `<div class="chat-sources">${message.sources.map((source) => `<span class="chat-source">${esc(source.title || source.source || "source")}</span>`).join("")}</div>` : ""}</div>`
              )
              .join("")}
          </div>`
        });
      } catch (error) {
        toast(error.message || "Could not load conversation", "error");
      }
    });
  };

  /* ---------------------------------------------------------------- automation */
  ROUTES.automation = async function automation() {
    view.innerHTML = `<div class="empty"><strong>Loading automation…</strong></div>`;
    const result = await api.get("/admin/automation/workflows");
    const workflows = result.data || [];
    const logsResult = await api.get("/admin/automation/logs?per_page=12");
    const logs = logsResult.data || [];
    const fields = [
      { name: "name", label: "Workflow name", full: true },
      { name: "event_key", label: "Event key", placeholder: "project.created" },
      { name: "description", label: "Description", type: "textarea", full: true, rows: 2 },
      { name: "webhook_url", label: "n8n webhook URL", type: "url", full: true },
      { name: "is_enabled", label: "Enabled", type: "checkbox" }
    ];
    view.innerHTML = `
      <div class="view-head"><div><h1>Automation</h1><p>n8n workflows triggered by platform events. Dispatch is skipped when unconfigured.</p></div>
        <div class="view-actions">${canAdmin() ? `<button class="btn btn-primary btn-sm" type="button" id="new-workflow">+ New workflow</button>` : ""}</div>
      </div>
      <div class="split">
        <div class="panel">
          <div class="panel-head"><h2>Workflows</h2><span class="note">${workflows.length} configured</span></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Workflow</th><th>Event</th><th>State</th><th>Last run</th><th style="text-align:right">Actions</th></tr></thead>
              <tbody>
                ${workflows.length
                  ? workflows
                      .map(
                        (workflow) => `<tr><td><div class="cell-title">${esc(workflow.name)}</div><div class="cell-sub">${esc(workflow.description || workflow.slug)}</div></td>
                        <td class="mono">${esc(workflow.event_key)}</td>
                        <td>${boolBadge(workflow.is_enabled, ["Enabled", "Disabled"], "success")}${workflow.last_status ? ` ${statusBadge(workflow.last_status)}` : ""}</td>
                        <td class="cell-nowrap">${esc(workflow.last_run_at ? fmtDateShort(workflow.last_run_at) : "Never")}</td>
                        <td><div class="row-actions">
                          ${canAdmin() ? `<button type="button" data-test="${workflow.id}">Test</button><button type="button" data-edit="${workflow.id}">Edit</button><button type="button" class="danger" data-delete="${workflow.id}">Delete</button>` : ""}
                        </div></td></tr>`
                      )
                      .join("")
                  : `<tr><td colspan="5"><div class="empty"><strong>No workflows</strong>Create one to connect n8n.</div></td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Recent runs</h2><span class="note">Last 12</span></div>
          <div class="panel-body">
            ${logs.length
              ? `<ul class="activity-list" style="margin:-1.1rem">${logs
                  .map(
                    (log) => `<li><span class="activity-dot"></span><div class="activity-main"><strong>${esc(log.event_key)}</strong><span>${esc(log.error_message || log.response_code || log.status)} · ${esc(log.duration_ms ?? 0)} ms</span></div><time>${esc(fmtDateShort(log.created_at))}</time></li>`
                  )
                  .join("")}</ul>`
              : `<div class="empty"><strong>No runs recorded</strong>Test a workflow or trigger a platform event.</div>`}
          </div>
        </div>
      </div>`;
    $("#new-workflow")?.addEventListener("click", () =>
      resourceForm({ title: "New workflow", endpoint: "/admin/automation/workflows", fields, after: automation })
    );
    view.onclick = async (event) => {
      const test = event.target.closest("[data-test]");
      if (test) {
        try {
          const result = await api.post(`/admin/automation/workflows/${test.dataset.test}/test`, {});
          const data = result.data || {};
          toast(`Test finished: ${data.status || "ok"}`, data.status === "success" ? "success" : "warning");
          ROUTES.automation();
        } catch (error) {
          toast(error.message || "Test failed", "error");
        }
        return;
      }
      const edit = event.target.closest("[data-edit]");
      if (edit) {
        const workflow = workflows.find((entry) => String(entry.id) === edit.dataset.edit);
        resourceForm({ title: "Edit workflow", endpoint: "/admin/automation/workflows", fields, item: workflow, after: automation });
        return;
      }
      const del = event.target.closest("[data-delete]");
      if (del) {
        if (!(await confirmAction("Delete this automation workflow?"))) return;
        try {
          await api.del(`/admin/automation/workflows/${del.dataset.delete}`);
          toast("Workflow deleted", "success");
          ROUTES.automation();
        } catch (error) {
          toast(error.message || "Delete failed", "error");
        }
      }
    };
  };

  /* ---------------------------------------------------------------- activity */
  ROUTES.activity = async function activity() {
    view.innerHTML = `<div class="empty"><strong>Loading activity logs…</strong></div>`;
    const result = await api.get("/admin/activity-logs?per_page=50");
    const items = result.data || [];
    const meta = result.meta || {};
    view.innerHTML = `
      <div class="view-head"><div><h1>Activity logs</h1><p>Immutable audit trail of administrative actions.</p></div></div>
      <div class="panel">
        <div class="filter-bar"><span class="note">Showing latest ${items.length} of ${meta.total ?? items.length}</span></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Action</th><th>Entity</th><th>User</th><th>Metadata</th><th>When</th></tr></thead>
            <tbody>
              ${items.length
                ? items
                    .map(
                      (item) => `<tr><td class="cell-title mono">${esc(item.action)}</td><td>${esc(item.entity_type || "—")}${item.entity_id ? ` #${esc(item.entity_id)}` : ""}</td><td>${esc(item.user_name || "System")}</td><td class="mono">${esc(truncate(JSON.stringify(item.metadata || {}), 80))}</td><td class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</td></tr>`
                    )
                    .join("")
                : `<tr><td colspan="5"><div class="empty"><strong>No activity yet</strong>Admin actions are recorded here.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;
  };

  /* ---------------------------------------------------------------- settings */
  ROUTES.settings = async function settings() {
    if (!canAdmin()) {
      view.innerHTML = `<div class="empty"><strong>Administrator access required</strong>Only admins can change system settings.</div>`;
      return;
    }
    view.innerHTML = `<div class="empty"><strong>Loading settings…</strong></div>`;
    const result = await api.get("/admin/settings");
    const items = result.data || [];
    view.innerHTML = `
      <div class="view-head"><div><h1>Settings</h1><p>Key/value configuration stored in the database. Values are JSON.</p></div></div>
      <div class="panel">
        <div class="panel-head"><h2>System settings</h2><span class="note">${items.length} keys</span></div>
        <div class="panel-body">
          <form id="settings-form" class="inline-form">
            <div class="form-error" id="settings-error"></div>
            ${items
              .map(
                (item, index) => `<div class="field-grid" style="align-items:start;padding-bottom:0.8rem;border-bottom:1px solid var(--line)">
                  <div class="form-field"><label>${esc(item.key)}</label><span class="hint">Category: ${esc(item.category)} · public: ${item.is_public ? "yes" : "no"}</span></div>
                  <div class="form-field"><textarea class="code" name="setting-${index}" rows="2">${esc(JSON.stringify(item.value, null, 2))}</textarea></div>
                </div>`
              )
              .join("") || `<div class="empty"><strong>No settings stored</strong>Seed the database or add keys below.</div>`}
            <div class="field-grid" style="margin-top:0.8rem">
              <div class="form-field"><label>New key</label><input name="new-key" placeholder="feature_flag" /></div>
              <div class="form-field"><label>New value (JSON)</label><input name="new-value" placeholder="true" /></div>
              <div class="form-field"><label>Category</label><input name="new-category" placeholder="general" /></div>
            </div>
            <div style="display:flex;justify-content:flex-end"><button class="btn btn-primary btn-sm" type="submit">Save settings</button></div>
          </form>
        </div>
      </div>`;
    const form = $("#settings-form");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#settings-error");
      errorBox.classList.remove("show");
      try {
        const payload = {};
        items.forEach((item, index) => {
          const raw = form.elements[`setting-${index}`].value;
          try {
            payload[item.key] = JSON.parse(raw);
          } catch (_error) {
            throw new Error(`Setting “${item.key}” contains invalid JSON.`);
          }
        });
        const newKey = form.elements["new-key"].value.trim();
        if (newKey) {
          const rawValue = form.elements["new-value"].value.trim() || "null";
          try {
            payload[newKey] = JSON.parse(rawValue);
          } catch (_error) {
            throw new Error("New setting value is not valid JSON.");
          }
        }
        await api.put("/admin/settings", { settings: payload, category: form.elements["new-category"].value.trim() || "general" });
        toast("Settings saved", "success");
        ROUTES.settings();
      } catch (error) {
        errorBox.textContent = error.message || "Unable to save settings";
        errorBox.classList.add("show");
      }
    });
  };

  /* ---------------------------------------------------------------- backups */
  ROUTES.backups = async function backups() {
    if (!canAdmin()) {
      view.innerHTML = `<div class="empty"><strong>Administrator access required</strong>Backups are restricted to admins.</div>`;
      return;
    }
    view.innerHTML = `<div class="empty"><strong>Loading backups…</strong></div>`;
    const result = await api.get("/admin/backups");
    const items = result.data || [];
    view.innerHTML = `
      <div class="view-head"><div><h1>Backups</h1><p>Database snapshots stored on the server. Download and keep a secure copy.</p></div>
        <div class="view-actions"><button class="btn btn-primary btn-sm" type="button" id="create-backup">Create backup</button></div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Filename</th><th>Size</th><th>Created</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody>
              ${items.length
                ? items
                    .map(
                      (item) => `<tr><td class="mono">${esc(item.filename)}</td><td>${esc(bytes(item.size_bytes))}</td><td class="cell-nowrap">${esc(fmtDateShort(item.created_at))}</td>
                      <td><div class="row-actions"><button type="button" data-download="${esc(item.filename)}">Download</button></div></td></tr>`
                    )
                    .join("")
                : `<tr><td colspan="4"><div class="empty"><strong>No backups yet</strong>Create the first snapshot.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;
    $("#create-backup").addEventListener("click", async () => {
      try {
        await api.post("/admin/backups", {});
        toast("Backup created", "success");
        ROUTES.backups();
      } catch (error) {
        toast(error.message || "Backup failed", "error");
      }
    });
    view.querySelector("tbody").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-download]");
      if (!button) return;
      try {
        await api.download(`/admin/backups/${encodeURIComponent(button.dataset.download)}`, button.dataset.download);
      } catch (error) {
        toast(error.message || "Download failed", "error");
      }
    });
  };

  ROUTES.notfound = async function notFound() {
    view.innerHTML = `<div class="empty"><strong>View not found</strong>Use the navigation to continue.</div>`;
  };

  /* ---------------------------------------------------------------- login / boot */
  $("#password-toggle").addEventListener("click", () => {
    setPasswordVisibility($("#login-password").type === "password");
  });

  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = $("#login-submit");
    const errorBox = $("#login-error");
    errorBox.hidden = true;
    button.disabled = true;
    try {
      const data = await api.login(form.elements.email.value.trim(), form.elements.password.value);
      currentUser = data.user;
      const firstName = (currentUser.name || "Admin").split(" ")[0];
      toast(`Welcome back, ${firstName}`, "success");
      await showApp();
    } catch (error) {
      errorBox.textContent = error.message || "Sign-in failed";
      errorBox.hidden = false;
      button.disabled = false;
    }
  });

  $("#sign-out").addEventListener("click", async () => {
    const button = $("#sign-out");
    button.disabled = true;
    navigationToken += 1;
    if (navigationController) navigationController.abort();
    navigationController = null;
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    try {
      await api.logout();
    } catch (_error) {
      api.clearSession();
    }
    currentUser = null;
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    showLogin();
    toast("Signed out", "success");
    button.disabled = false;
  });

  $("#theme-toggle").addEventListener("click", () => {
    ui.applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
  });

  $("#refresh-view").addEventListener("click", () => navigate());

  $("#mobile-menu").addEventListener("click", () => {
    $("#sidebar").classList.toggle("open");
    $("#sidebar-scrim").classList.toggle("open");
  });
  $("#sidebar-scrim").addEventListener("click", () => {
    $("#sidebar").classList.remove("open");
    $("#sidebar-scrim").classList.remove("open");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modalRoot.classList.contains("open")) closeModal();
  });
  window.addEventListener("hashchange", () => {
    if (!$("#app-view").hidden) navigate();
  });
  window.addEventListener("nexus:unauthorized", () => {
    const wasSignedIn = $("#login-view").hidden;
    navigationToken += 1;
    if (navigationController) navigationController.abort();
    navigationController = null;
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    currentUser = null;
    showLogin();
    if (wasSignedIn) toast("Session expired — sign in again", "warning");
  });

  modalRoot.addEventListener("click", (event) => {
    if (event.target.classList.contains("modal-backdrop")) closeModal();
  });

  async function boot() {
    ui.initTheme();
    if (!api.token()) {
      showLogin();
      return;
    }
    try {
      const result = await api.get("/auth/me", { auth: true });
      currentUser = result.data;
      await showApp();
    } catch (_error) {
      api.clearSession();
      showLogin();
    }
  }

  boot();
})();
