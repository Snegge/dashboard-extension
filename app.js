"use strict";

const STORAGE_KEYS = {
  tiles: "dashboardTiles",
  theme: "dashboardTheme"
};

const DEFAULT_TILES = [
  {
    id: createId(),
    title: "GitHub",
    url: "https://github.com"
  },
  {
    id: createId(),
    title: "Gmail",
    url: "https://mail.google.com"
  },
  {
    id: createId(),
    title: "YouTube",
    url: "https://www.youtube.com"
  },
  {
    id: createId(),
    title: "Google Drive",
    url: "https://drive.google.com"
  }
];

const elements = {
  tilesGrid: document.querySelector("#tilesGrid"),
  reorderStatus: document.querySelector("#reorderStatus"),
  emptyMessage: document.querySelector("#emptyMessage"),
  addTileButton: document.querySelector("#addTileButton"),
  tileDialog: document.querySelector("#tileDialog"),
  tileForm: document.querySelector("#tileForm"),
  tileId: document.querySelector("#tileId"),
  tileTitle: document.querySelector("#tileTitle"),
  tileUrl: document.querySelector("#tileUrl"),
  dialogTitle: document.querySelector("#dialogTitle"),
  formError: document.querySelector("#formError"),
  closeDialogButton:
    document.querySelector("#closeDialogButton"),
  cancelButton: document.querySelector("#cancelButton"),
  themeButton: document.querySelector("#themeButton"),
  searchForm: document.querySelector("#searchForm"),
  searchInput: document.querySelector("#searchInput"),
  dateText: document.querySelector("#dateText"),
  greeting: document.querySelector("#greeting"),
  timeText: document.querySelector("#timeText")
};

let tiles = [];

init().catch((error) => {
  console.error(
    "Dashboard initialization failed:",
    error
  );
});

async function init() {
  await loadState();
  renderTiles();
  updateClock();

  window.setInterval(updateClock, 1000);

  registerEvents();
}

async function loadState() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.tiles,
    STORAGE_KEYS.theme
  ]);

  tiles = Array.isArray(stored[STORAGE_KEYS.tiles])
    ? stored[STORAGE_KEYS.tiles]
    : DEFAULT_TILES;

  const savedTheme = stored[STORAGE_KEYS.theme];

  const preferredTheme = window.matchMedia(
    "(prefers-color-scheme: dark)"
  ).matches
    ? "dark"
    : "light";

  const initialTheme =
    savedTheme === "dark" || savedTheme === "light"
      ? savedTheme
      : preferredTheme;

  applyTheme(initialTheme);

  if (!Array.isArray(stored[STORAGE_KEYS.tiles])) {
    await saveTiles();
  }
}

function registerEvents() {
  elements.addTileButton.addEventListener(
    "click",
    () => openTileDialog()
  );

  elements.closeDialogButton.addEventListener(
    "click",
    closeTileDialog
  );

  elements.cancelButton.addEventListener(
    "click",
    closeTileDialog
  );

  elements.tileForm.addEventListener(
    "submit",
    handleTileSubmit
  );

  elements.themeButton.addEventListener(
    "click",
    toggleTheme
  );

  elements.searchForm.addEventListener(
    "submit",
    handleSearch
  );

  document.addEventListener("keydown", (event) => {
    const activeTag =
      document.activeElement?.tagName;

    const isTyping =
      activeTag === "INPUT" ||
      activeTag === "TEXTAREA";

    if (
      event.key === "/" &&
      !isTyping &&
      !elements.tileDialog.open
    ) {
      event.preventDefault();
      elements.searchInput.focus();
    }
  });
}

function renderTiles() {
  elements.tilesGrid.replaceChildren();

  elements.emptyMessage.hidden =
    tiles.length !== 0;

  for (const tile of tiles) {
    const tileElement =
      createTileElement(tile);

    elements.tilesGrid.append(tileElement);
  }
}

function createTileElement(tile) {
  const article = document.createElement("article");
  article.className = "tile";
  article.dataset.tileId = tile.id;

  const link = document.createElement("a");
  link.className = "tile-link";
  link.href = tile.url;
  link.draggable = false;
  link.title = "Hold to move; Alt + Left/Right to reorder";
  link.addEventListener("keydown", (event) => {
    if (!event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const index = tiles.findIndex((item) => item.id === tile.id);
    const target = tiles[index + (event.key === "ArrowLeft" ? -1 : 1)];
    if (target) moveTile(tile.id, target.id);
  });
  registerTileDrag(article, link, tile.id);

  const iconWrapper =
    document.createElement("div");

  iconWrapper.className = "tile-icon";

  const icon = document.createElement("img");
  icon.src = createFaviconUrl(tile.url);
  icon.alt = "";
  icon.draggable = false;
  icon.width = 30;
  icon.height = 30;

  const title = document.createElement("p");
  title.className = "tile-title";
  title.textContent = tile.title;

  const host = document.createElement("p");
  host.className = "tile-host";

  host.textContent = new URL(tile.url)
    .hostname
    .replace(/^www\./, "");

  iconWrapper.append(icon);
  link.append(iconWrapper, title, host);

  const actions =
    document.createElement("div");

  actions.className = "tile-actions";

  const editButton = createActionButton(
    "Edit",
    "Edit tile",
    () => {
      openTileDialog(tile);
    }
  );

  const deleteButton = createActionButton(
    "Delete",
    "Delete tile",
    () => {
      deleteTile(tile.id);
    }
  );

  deleteButton.classList.add("delete");

  actions.append(
    editButton,
    deleteButton
  );

  article.append(
    link,
    actions
  );

  return article;
}

let savingOrder = false;

async function moveTile(id, targetId) {
  const from = tiles.findIndex((tile) => tile.id === id);
  const to = tiles.findIndex((tile) => tile.id === targetId);
  if (savingOrder || from < 0 || to < 0 || from === to) return;

  savingOrder = true;
  const previous = tiles.slice();
  const [tile] = tiles.splice(from, 1);
  tiles.splice(to, 0, tile);
  try {
    await saveTiles();
    elements.reorderStatus.textContent = `${tile.title} moved to position ${to + 1}.`;
  } catch (error) {
    tiles = previous;
    elements.reorderStatus.textContent = "Could not save tile order. Please try again.";
    console.error("Could not save tile order:", error);
  } finally {
    savingOrder = false;
    renderTiles();
    const article = Array.from(elements.tilesGrid.children)
      .find((element) => element.dataset.tileId === id);
    article?.querySelector("a").focus({ preventScroll: true });
  }
}

function registerTileDrag(article, link, id) {
  let gesture = null;
  let suppressClick = false;

  link.addEventListener("click", (event) => {
    if (suppressClick) {
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    }
  });
  link.addEventListener("contextmenu", (event) => {
    if (gesture?.active) event.preventDefault();
  });
  link.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary || gesture || savingOrder) return;
    suppressClick = false;
    gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    link.setPointerCapture(event.pointerId);
    gesture.timer = window.setTimeout(() => {
      gesture.active = true;
      suppressClick = true;
      const rect = article.getBoundingClientRect();
      gesture.offsetX = gesture.x - rect.left;
      gesture.offsetY = gesture.y - rect.top;
      gesture.preview = article.cloneNode(true);
      gesture.preview.classList.add("drag-preview");
      gesture.preview.setAttribute("aria-hidden", "true");
      gesture.preview.inert = true;
      Object.assign(gesture.preview.style, {
        width: `${rect.width}px`, height: `${rect.height}px`,
        left: `${rect.left}px`, top: `${rect.top}px`
      });
      document.body.append(gesture.preview);
      article.classList.add("dragging");
      elements.reorderStatus.textContent = "Move over another tile and release. Escape cancels.";
    }, 350);
  });
  link.addEventListener("pointermove", (event) => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.active) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) finish(false);
      return;
    }
    gesture.preview.style.left = `${event.clientX - gesture.offsetX}px`;
    gesture.preview.style.top = `${event.clientY - gesture.offsetY}px`;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".tile");
    gesture.overGrid = !!target && target.parentElement === elements.tilesGrid;
    if (!gesture.overGrid || target === article) return;

    const siblings = Array.from(elements.tilesGrid.children);
    const positions = siblings.map((tile) => tile.getBoundingClientRect());
    const movingForward = siblings.indexOf(article) < siblings.indexOf(target);
    elements.tilesGrid.insertBefore(article, movingForward ? target.nextSibling : target);
    link.setPointerCapture(gesture.pointerId);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      siblings.forEach((tile, index) => {
        if (tile === article) return;
        const next = tile.getBoundingClientRect();
        tile.getAnimations().forEach((animation) => animation.cancel());
        tile.animate([
          { transform: `translate(${positions[index].left - next.left}px, ${positions[index].top - next.top}px)` },
          { transform: "translate(0, 0)" }
        ], { duration: 180, easing: "ease-out" });
      });
    }
  });

  function finish(commit) {
    if (!gesture) return;
    const { timer, pointerId, active, preview, overGrid } = gesture;
    const index = Array.from(elements.tilesGrid.children).indexOf(article);
    const targetId = tiles[index]?.id;
    gesture = null;
    window.clearTimeout(timer);
    article.classList.remove("dragging");
    preview?.remove();
    if (link.hasPointerCapture(pointerId)) link.releasePointerCapture(pointerId);
    if (active) {
      elements.reorderStatus.textContent = "Move cancelled.";
      // The synthetic click follows pointerup; do not suppress a later normal click.
      window.setTimeout(() => { suppressClick = false; }, 0);
      // Restore the model order before saving so cancellation never changes stored data.
      const children = Array.from(elements.tilesGrid.children);
      tiles.forEach((tile) => {
        elements.tilesGrid.append(children.find((child) => child.dataset.tileId === tile.id));
      });
      if (commit && overGrid && targetId !== id) moveTile(id, targetId);
    }
  }

  link.addEventListener("pointerup", () => finish(true));
  link.addEventListener("pointercancel", () => finish(false));
  link.addEventListener("lostpointercapture", () => finish(false));
  link.addEventListener("keydown", (event) => {
    if (event.key === "Escape") finish(false);
  });
}

function createActionButton(
  text,
  label,
  handler
) {
  const button =
    document.createElement("button");

  button.className = "tile-action";
  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", handler);

  return button;
}

function openTileDialog(tile = null) {
  elements.tileForm.reset();
  elements.formError.textContent = "";

  if (tile) {
    elements.dialogTitle.textContent =
      "Edit tile";

    elements.tileId.value = tile.id;
    elements.tileTitle.value = tile.title;
    elements.tileUrl.value = tile.url;
  } else {
    elements.dialogTitle.textContent =
      "Add tile";

    elements.tileId.value = "";
  }

  elements.tileDialog.showModal();
  elements.tileTitle.focus();
}

function closeTileDialog() {
  elements.tileDialog.close();
  elements.tileForm.reset();
  elements.formError.textContent = "";
}

async function handleTileSubmit(event) {
  event.preventDefault();

  const title =
    elements.tileTitle.value.trim();

  const normalizedUrl = normalizeUrl(
    elements.tileUrl.value
  );

  if (!title) {
    elements.formError.textContent =
      "Enter a title.";

    return;
  }

  if (!normalizedUrl) {
    elements.formError.textContent =
      "Enter a valid HTTP or HTTPS URL.";

    return;
  }

  const editingId =
    elements.tileId.value;

  if (editingId) {
    tiles = tiles.map((tile) => {
      if (tile.id !== editingId) {
        return tile;
      }

      return {
        ...tile,
        title,
        url: normalizedUrl
      };
    });
  } else {
    tiles.push({
      id: createId(),
      title,
      url: normalizedUrl
    });
  }

  await saveTiles();

  renderTiles();
  closeTileDialog();
}

async function deleteTile(id) {
  const tile = tiles.find(
    (item) => item.id === id
  );

  if (!tile) {
    return;
  }

  const confirmed = window.confirm(
    `Delete the tile "${tile.title}"?`
  );

  if (!confirmed) {
    return;
  }

  tiles = tiles.filter(
    (item) => item.id !== id
  );

  await saveTiles();
  renderTiles();
}

async function saveTiles() {
  await chrome.storage.local.set({
    [STORAGE_KEYS.tiles]: tiles
  });
}

function normalizeUrl(value) {
  let candidate = value.trim();

  if (!candidate) {
    return null;
  }

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const url = new URL(candidate);

    const validProtocol =
      url.protocol === "http:" ||
      url.protocol === "https:";

    if (!validProtocol) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

function createFaviconUrl(pageUrl) {
  const faviconUrl = new URL(
    chrome.runtime.getURL("/_favicon/")
  );

  faviconUrl.searchParams.set(
    "pageUrl",
    pageUrl
  );

  faviconUrl.searchParams.set(
    "size",
    "64"
  );

  return faviconUrl.toString();
}

function handleSearch(event) {
  event.preventDefault();

  const query =
    elements.searchInput.value.trim();

  if (!query) {
    return;
  }

  const encodedQuery =
    encodeURIComponent(query);

  window.location.href =
    `https://www.google.com/search?q=${encodedQuery}`;
}

async function toggleTheme() {
  const currentTheme =
    document.documentElement.dataset.theme;

  const nextTheme =
    currentTheme === "dark"
      ? "light"
      : "dark";

  applyTheme(nextTheme);

  await chrome.storage.local.set({
    [STORAGE_KEYS.theme]: nextTheme
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme =
    theme;

  elements.themeButton.textContent =
    theme === "dark"
      ? "Light mode"
      : "Dark mode";
}

function updateClock() {
  const now = new Date();
  const hour = now.getHours();

  elements.dateText.textContent =
    new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(now);

  elements.timeText.textContent =
    new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }).format(now);

  if (hour < 12) {
    elements.greeting.textContent =
      "Good morning";
  } else if (hour < 18) {
    elements.greeting.textContent =
      "Good afternoon";
  } else {
    elements.greeting.textContent =
      "Good evening";
  }
}

function createId() {
  if (
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  const timestamp = Date.now();
  const randomPart = Math
    .random()
    .toString(16)
    .slice(2);

  return `${timestamp}-${randomPart}`;
}